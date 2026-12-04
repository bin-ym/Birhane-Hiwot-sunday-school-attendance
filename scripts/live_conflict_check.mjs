import dns from "node:dns";
import fs from "node:fs";
import dotenv from "dotenv";
import { MongoClient } from "mongodb";
import * as XLSX from "xlsx";
import {
  ALLOWED_WORKSHEETS,
  GRADE_CANONICAL_MAP,
  generateProposedIdentifier,
  normalizeAmharicText,
  parseStudentRow,
} from "./prepare-grades-8-and-12-dry-run.mjs";

try {
  dns.setServers(["8.8.8.8", "1.1.1.1", ...dns.getServers()]);
} catch {}

dotenv.config({ path: ".env.local" });
if (!process.env.MONGODB_URI && !process.env.MONGODB_READONLY_URI) {
  dotenv.config({ path: ".env" });
}

const uri = process.env.MONGODB_READONLY_URI || process.env.MONGODB_URI;
const targetDb = process.env.MONGODB_DB || "sunday_school";

async function main() {
  console.log("=== Phase 1: Live Read-Only Conflict Check against Atlas ===");
  console.log(`Database: ${targetDb}`);
  console.log(`Connection URI user: read-only account\n`);

  // 1. Read workbook and extract the 58 students to be imported
  const wbPath = "docs/የ 2019 ዓ_ም የከሰዓት መርሐ ግብር.xlsx";
  const buffer = fs.readFileSync(wbPath);
  const wb = XLSX.read(buffer, { type: "buffer" });

  const batchStudents = [];
  const proposedIds = [];

  for (const sheetName of ALLOWED_WORKSHEETS) {
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
    const canonicalGrade = GRADE_CANONICAL_MAP[sheetName];

    let seq = 0;
    for (let r = 2; r < rows.length; r++) {
      const parsed = parseStudentRow(rows[r], r, canonicalGrade, "2019", "Regular");
      if (parsed.type !== "STUDENT_RECORD") continue;
      seq++;

      // Check single-part name exclusion for 'በላቸው'
      if (!parsed.student.Father_Name) {
        console.log(`[EXCLUSION] Row ${r + 1} (Serial ${parsed.rawIdentifier}, Seq ${seq}): Single-part name "${parsed.rawName}" is EXCLUDED per user instruction.`);
        continue;
      }

      const assignedId = generateProposedIdentifier(sheetName, seq, "2019");
      parsed.student.Unique_ID = assignedId;
      proposedIds.push(assignedId);
      batchStudents.push({
        sheet: sheetName,
        rowNumber: r + 1,
        serial: parsed.rawIdentifier,
        seq,
        uniqueId: assignedId,
        firstName: parsed.student.First_Name,
        fatherName: parsed.student.Father_Name,
        rawName: parsed.rawName,
        grade: canonicalGrade,
        sex: parsed.student.Sex,
      });
    }
  }

  console.log(`\nPrepared ${batchStudents.length} candidates for conflict verification:`);
  console.log(`- Grade 8: ${batchStudents.filter(b => b.sheet.startsWith("8")).length} candidates`);
  console.log(`- Grade 12: ${batchStudents.filter(b => b.sheet.startsWith("12")).length} candidates`);

  // 2. Connect read-only to MongoDB
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(targetDb);
  const studentsCol = db.collection("students");

  // Inspect existing records in DB
  const existingAll = await studentsCol.find({}, { projection: { Unique_ID: 1, First_Name: 1, Father_Name: 1, Grade: 1, Academic_Year: 1 } }).toArray();
  console.log(`\nExisting students in DB: ${existingAll.length}`);
  const existingByGrade = {};
  for (const s of existingAll) {
    const g = `${s.Grade || 'Unknown'} (${s.Academic_Year || 'No Year'})`;
    existingByGrade[g] = (existingByGrade[g] || 0) + 1;
  }
  console.log("Existing distribution:", existingByGrade);

  // Check 1: Unique_ID conflict
  console.log("\n--- Checking Unique_ID Conflicts ---");
  const idConflicts = await studentsCol.find({ Unique_ID: { $in: proposedIds } }).toArray();
  if (idConflicts.length === 0) {
    console.log(`✓ ZERO Unique_ID conflicts! None of the ${proposedIds.length} proposed IDs exist in DB.`);
  } else {
    console.log(`⚠ Found ${idConflicts.length} Unique_ID conflict(s):`, idConflicts.map(c => c.Unique_ID));
  }

  // Check 2: Name + Academic Year conflict
  console.log("\n--- Checking Name + Grade + Academic_Year Conflicts ---");
  const nameConflicts = [];
  for (const candidate of batchStudents) {
    const match = await studentsCol.findOne({
      First_Name: candidate.firstName,
      Father_Name: candidate.fatherName,
      Grade: candidate.grade,
      Academic_Year: "2019",
    });
    if (match) {
      nameConflicts.push({ candidate, existing: match });
    }
  }

  if (nameConflicts.length === 0) {
    console.log(`✓ ZERO Name conflicts for Grade 8 and 12 in Academic Year 2019!`);
  } else {
    console.log(`⚠ Found ${nameConflicts.length} Name conflict(s)!`);
    for (const c of nameConflicts) {
      console.log(`  - Candidate ${c.candidate.rawName} (${c.candidate.uniqueId}) matches existing student _id: ${c.existing._id}`);
    }
  }

  // Check 3: Overall Name collisions across ANY academic year
  console.log("\n--- Checking Name collisions across all years (informational) ---");
  let anyYearCollisions = 0;
  for (const candidate of batchStudents) {
    const match = await studentsCol.findOne({
      First_Name: candidate.firstName,
      Father_Name: candidate.fatherName,
    });
    if (match) {
      anyYearCollisions++;
      console.log(`  [Info] Candidate "${candidate.rawName}" matches an existing student from Grade: "${match.Grade}", Year: "${match.Academic_Year}", ID: "${match.Unique_ID}"`);
    }
  }
  if (anyYearCollisions === 0) {
    console.log("✓ No name overlaps with students from other years.");
  } else {
    console.log(`Info: Found ${anyYearCollisions} student(s) with identical names in other years/grades.`);
  }

  // Check 4: Index verification
  console.log("\n--- Existing Indexes on 'students' collection ---");
  const indexes = await studentsCol.indexes();
  for (const idx of indexes) {
    console.log(`- ${idx.name}: ${JSON.stringify(idx.key)} (unique: ${Boolean(idx.unique)}, sparse: ${Boolean(idx.sparse)})`);
  }

  await client.close();

  const isSafe = idConflicts.length === 0 && nameConflicts.length === 0;
  console.log(`\n=================================================`);
  console.log(`Live Preflight Result: ${isSafe ? "CLEAN / SAFE TO PROCEED" : "CONFLICTS DETECTED"}`);
  console.log(`=================================================`);
}

main().catch(err => {
  console.error("Conflict check error:", err);
  process.exit(1);
});
