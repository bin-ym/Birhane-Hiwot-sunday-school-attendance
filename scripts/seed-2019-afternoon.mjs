#!/usr/bin/env node
/**
 * Seeder script for 2019 Afternoon (ከሰዓት) classes from Excel workbook:
 * docs/የ 2019 ዓ_ም የከሰዓት መርሐ ግብር.xlsx
 *
 * Requirements:
 * 1. Seed '8(ስምንተኛ)' sheet into Grade 'ስምንተኛ ክፍል ከሰዓት'.
 * 2. Update existing students with phone/age/sex/name if present in Excel.
 * 3. Add new students found in Excel with canonical Unique_ID, QR code, and enrollment.
 * 4. Import / upsert attendance marks for all 6 afternoon grades across all recorded dates.
 *
 * Usage:
 *   node scripts/seed-2019-afternoon.mjs --dry-run
 *   node scripts/seed-2019-afternoon.mjs
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import * as XLSX from "xlsx";
import QRCode from "qrcode";
import { MongoClient, ObjectId } from "mongodb";

// Parse CLI flags
const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");

const FILE_PATH = path.join("docs", "የ 2019 ዓ_ም የከሰዓት መርሐ ግብር.xlsx");
const ACADEMIC_YEAR = "2019";
const CLASS_SESSION_ID = new ObjectId("6ac7707df4f6b9cb3046c65b"); // "Sunday Afternoon Adults"
const CLASS_SESSION_NAME = "ከሰዓት አዋቂ";

// Load environment variables from .env.local or .env
try {
  const envFile = fs.existsSync(".env.local") ? ".env.local" : ".env";
  const content = fs.readFileSync(envFile, "utf8");
  for (const line of content.split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
    }
  }
} catch (err) {
  // Ignored
}

if (!process.env.MONGODB_URI) {
  console.error("❌ MONGODB_URI is not set in environment or .env.local");
  process.exit(1);
}

const DB_NAME = process.env.MONGODB_DB?.replace(/ /g, "\u00A0") || "sunday_school";

// Ethiopian Calendar Helper
const MONTH_STEMS = [
  { stem: "መስ", month: 1, name: "መስከረም" },
  { stem: "ጥቅ", month: 2, name: "ጥቅምት" },
  { stem: "ህዳ", month: 3, name: "ህዳር" },
  { stem: "ሕዳ", month: 3, name: "ህዳር" },
  { stem: "ታህ", month: 4, name: "ታህሳስ" },
  { stem: "ታኅ", month: 4, name: "ታህሳስ" },
  { stem: "ጥር", month: 5, name: "ጥር" },
  { stem: "የካ", month: 6, name: "የካቲት" },
  { stem: "መጋ", month: 7, name: "መጋቢት" },
  { stem: "ሚያ", month: 8, name: "ሚያዚያ" },
  { stem: "ግን", month: 9, name: "ግንቦት" },
  { stem: "ሰኔ", month: 10, name: "ሰኔ" },
  { stem: "ሐም", month: 11, name: "ሐምሌ" },
  { stem: "ሃም", month: 11, name: "ሐምሌ" },
  { stem: "ነሐ", month: 12, name: "ነሐሴ" },
  { stem: "ነሃ", month: 12, name: "ነሐሴ" },
  { stem: "ጳጉ", month: 13, name: "ጳጉሜ" },
];

function ethiopianToGregorianISO(year, month, day) {
  const gNewYear = new Date(Date.UTC(year + 7, 8, ((year - 1) % 4 === 3) ? 12 : 11));
  const dayCount = (month - 1) * 30 + day - 1;
  const d = new Date(gNewYear.getTime() + dayCount * 86400000);
  return d.toISOString().slice(0, 10);
}

// QR Code Helpers
const PREFIX = "BHSSQR";
const VERSION = "v1";
const QR_SECRET =
  process.env.QR_SECRET ||
  process.env.NEXTAUTH_SECRET ||
  "fa53e51e20ee201b0f5a5efbbbb5d5851c49a0b711b992ffaddeaafa015aa690";

function createSignedQrText(uniqueId) {
  const payload = {
    uniqueId,
    iat: Date.now(),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8")
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  const signingInput = `${PREFIX}|${VERSION}|${payloadB64}`;
  const sig = crypto
    .createHmac("sha256", QR_SECRET)
    .update(signingInput)
    .digest();
  const sigB64 = Buffer.from(sig)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  return `${signingInput}.${sigB64}`;
}

async function generateQrDataUrl(text) {
  return QRCode.toDataURL(text);
}

function normalize(v) {
  return String(v ?? "").replace(/\s+/g, " ").trim();
}

function cleanPhone(raw) {
  if (raw === null || raw === undefined) return "";
  let digits = String(raw).replace(/\D/g, "");
  if (digits.startsWith("251")) digits = digits.slice(3);
  return digits;
}

function splitFullName(fullName) {
  const parts = fullName.split(" ").filter(Boolean);
  if (parts.length === 0) return { firstName: "", fatherName: "", grandfatherName: "" };
  if (parts.length === 1) return { firstName: parts[0], fatherName: "", grandfatherName: "" };
  if (parts.length === 2) return { firstName: parts[0], fatherName: parts[1], grandfatherName: "" };
  return {
    firstName: parts[0],
    fatherName: parts[1],
    grandfatherName: parts.slice(2).join(" "),
  };
}

// Sheet configuration
const SHEET_CONFIGS = [
  {
    sheetName: "8(ስምንተኛ)",
    gradeName: "ስምንተኛ ክፍል ከሰዓት",
    gradePrefix: "ብሕ/19/08/",
    startCol: 5,
    hasSexCol: true,
  },
  {
    sheetName: "7(ሰባተኛ)",
    gradeName: "ሰባተኛ ክፍል ከሰዓት",
    gradePrefix: "ብሕ/19/07/",
    startCol: 4, // Col 2 is Age, Col 3 is Phone (No sex col)
    hasSexCol: false,
  },
  {
    sheetName: "9(ዘጠነኛ)",
    gradeName: "ዘጠነኛ ክፍል",
    gradePrefix: "ብሕ/19/09/",
    startCol: 5,
    hasSexCol: true,
  },
  {
    sheetName: "10(አሥረኛ)",
    gradeName: "አስረኛ ክፍል",
    gradePrefix: "ብሕ/19/10/",
    startCol: 5,
    hasSexCol: true,
  },
  {
    sheetName: "11(አሥራ አንድ)",
    gradeName: "አስራ አንደኛ ክፍል",
    gradePrefix: "ብሕ/19/11/",
    startCol: 5,
    hasSexCol: true,
  },
  {
    sheetName: "12(አሥራ ሁለት)",
    gradeName: "አስራ ሁለተኛ ክፍል",
    gradePrefix: "ብሕ/19/12/",
    startCol: 5,
    hasSexCol: true,
  },
];

async function main() {
  console.log("=================================================================");
  console.log(`BHSS 2019 Afternoon Seeder: "${FILE_PATH}"`);
  console.log(`Mode: ${DRY_RUN ? "DRY-RUN (Simulated, no database writes)" : "LIVE (Writing to MongoDB)"}`);
  console.log(`Database: "${DB_NAME}"`);
  console.log("=================================================================\n");

  if (!fs.existsSync(FILE_PATH)) {
    throw new Error(`Excel file not found at ${FILE_PATH}`);
  }

  const wb = XLSX.read(fs.readFileSync(FILE_PATH), { type: "buffer" });
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db(DB_NAME);

  const studentsCol = db.collection("students");
  const attendanceCol = db.collection("attendance");
  const enrollmentsCol = db.collection("enrollments");

  // Load all existing 2019 students into memory for fast lookup
  const existingStudents = await studentsCol.find({ Academic_Year: ACADEMIC_YEAR }).toArray();
  console.log(`Loaded ${existingStudents.length} existing students for Academic_Year ${ACADEMIC_YEAR} from database.\n`);

  const studentByUid = new Map();
  const studentsByGrade = new Map();
  for (const s of existingStudents) {
    if (s.Unique_ID) studentByUid.set(s.Unique_ID, s);
    if (!studentsByGrade.has(s.Grade)) studentsByGrade.set(s.Grade, []);
    studentsByGrade.get(s.Grade).push(s);
  }

  const nowIso = new Date().toISOString();

  // Stats
  let totalStudentsCreated = 0;
  let totalStudentsUpdated = 0;
  let totalEnrollmentsCreated = 0;
  let totalAttendanceUpserted = 0;
  const gradeSummaries = [];

  for (const cfg of SHEET_CONFIGS) {
    console.log(`-----------------------------------------------------------------`);
    console.log(`Processing Sheet: "${cfg.sheetName}" -> DB Grade: "${cfg.gradeName}"`);

    const ws = wb.Sheets[cfg.sheetName];
    if (!ws) {
      console.warn(`⚠ Sheet "${cfg.sheetName}" not found in workbook! Skipping.`);
      continue;
    }

    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
    if (rows.length < 2) {
      console.warn(`⚠ Sheet "${cfg.sheetName}" has fewer than 2 rows! Skipping.`);
      continue;
    }

    const row0 = rows[0];
    const row1 = rows[1];

    // Detect date columns
    const dateColumns = [];
    let currentMonthObj = null;
    for (let c = cfg.startCol; c < row0.length; c++) {
      const mLabel = normalize(row0[c]);
      if (mLabel) {
        const hit = MONTH_STEMS.find((m) => mLabel.startsWith(m.stem));
        if (hit) currentMonthObj = hit;
      }
      const dayRaw = row1[c];
      const day = typeof dayRaw === "number" ? dayRaw : parseInt(dayRaw, 10);
      if (currentMonthObj && Number.isInteger(day) && day >= 1 && day <= 30) {
        const iso = ethiopianToGregorianISO(2019, currentMonthObj.month, day);
        const ethStr = `${day} ${currentMonthObj.name} 2019`;
        dateColumns.push({
          col: c,
          month: currentMonthObj.month,
          monthName: currentMonthObj.name,
          day,
          iso,
          ethStr,
        });
      }
    }

    console.log(`Detected ${dateColumns.length} date columns: ${dateColumns.map((d) => d.ethStr).join(", ")}`);

    // Collect student rows
    const excelStudents = [];
    for (let r = 2; r < rows.length; r++) {
      const row = rows[r];
      const rawCol0 = normalize(row[0]);
      const fullName = normalize(row[1]);

      // Student row must have a non-empty name
      if (!fullName) continue;

      let age = null;
      let sex = "";
      let phone = "";

      if (cfg.hasSexCol) {
        const rawAge = row[2];
        age = typeof rawAge === "number" ? rawAge : parseInt(rawAge, 10) || null;
        const rawSex = normalize(row[3]);
        if (rawSex.startsWith("ወ")) sex = "ወ";
        else if (rawSex.startsWith("ሴ")) sex = "ሴ";
        phone = cleanPhone(row[4]);
      } else {
        const rawAge = row[2];
        age = typeof rawAge === "number" ? rawAge : parseInt(rawAge, 10) || null;
        phone = cleanPhone(row[3]);
      }

      excelStudents.push({
        rowIndex: r,
        rawCol0,
        fullName,
        age,
        sex,
        phone,
        row,
      });
    }

    console.log(`Found ${excelStudents.length} valid student rows in Excel sheet.`);

    const gradeStudents = studentsByGrade.get(cfg.gradeName) || [];
    let sheetStudentsCreated = 0;
    let sheetStudentsUpdated = 0;
    let sheetAttendanceUpsertOps = [];

    for (const item of excelStudents) {
      let matchedStudent = null;
      let targetUniqueId = "";

      // 1. Resolve Unique_ID and matching student
      if (cfg.sheetName === "11(አሥራ አንድ)") {
        // Sheet 11 mapping:
        // Try match by full name or phone among existing Grade 11 students
        const normItemName = item.fullName.replace(/\s+/g, " ");
        matchedStudent = gradeStudents.find((s) => {
          if (!s.Full_Name || s.Full_Name.trim() === "") return false;
          const dbNorm = s.Full_Name.replace(/\s+/g, " ");
          const nameMatch = dbNorm === normItemName || dbNorm.includes(normItemName) || normItemName.includes(dbNorm);
          const phoneMatch = item.phone && s.Phone_Number && cleanPhone(s.Phone_Number) === item.phone;
          return nameMatch || phoneMatch;
        });

        if (!matchedStudent) {
          if (item.fullName === "እምነጽዮን") {
            targetUniqueId = `${cfg.gradePrefix}025`;
          } else if (item.fullName === "ንጉሴ") {
            targetUniqueId = `${cfg.gradePrefix}026`;
          } else {
            const nextSeq = gradeStudents.length + sheetStudentsCreated + 1;
            targetUniqueId = `${cfg.gradePrefix}${String(nextSeq).padStart(3, "0")}`;
          }
          matchedStudent = studentByUid.get(targetUniqueId) || null;
        } else {
          targetUniqueId = matchedStudent.Unique_ID;
        }
      } else {
        // Standard numeric ID mapping from Col 0
        const numericId = parseInt(item.rawCol0.replace(/\D/g, ""), 10);
        if (!Number.isInteger(numericId) || numericId <= 0) {
          // Skip unnumbered rows (e.g. trailing notes or unassigned rows)
          continue;
        }
        targetUniqueId = `${cfg.gradePrefix}${String(numericId).padStart(3, "0")}`;
        matchedStudent = studentByUid.get(targetUniqueId) || null;
      }

      // 2. Insert or update student
      if (!matchedStudent) {
        // Create new student
        const { firstName, fatherName, grandfatherName } = splitFullName(item.fullName);
        const signedQr = createSignedQrText(targetUniqueId);
        const qrImage = await generateQrDataUrl(signedQr);

        const newStudentDoc = {
          _id: new ObjectId(),
          Unique_ID: targetUniqueId,
          First_Name: firstName,
          Father_Name: fatherName,
          Grandfather_Name: grandfatherName,
          Full_Name: item.fullName,
          Grade: cfg.gradeName,
          Academic_Year: ACADEMIC_YEAR,
          Registration_Date: nowIso,
          Status: "Active",
          Sex: item.sex || "",
          Age: item.age,
          Phone_Number: item.phone,
          qrCode: signedQr,
          qrCodeImage: qrImage,
          isArchived: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        const newEnrollmentDoc = {
          _id: new ObjectId(),
          studentId: newStudentDoc._id,
          uniqueId: targetUniqueId,
          academicYear: ACADEMIC_YEAR,
          grade: cfg.gradeName,
          section: "A",
          classification: "Sunday School",
          status: "active",
          isCurrent: true,
          classSessionId: CLASS_SESSION_ID,
          classSessionName: CLASS_SESSION_NAME,
          enrollmentDate: nowIso,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        if (!DRY_RUN) {
          await studentsCol.insertOne(newStudentDoc);
          await enrollmentsCol.insertOne(newEnrollmentDoc);
        }

        matchedStudent = newStudentDoc;
        studentByUid.set(targetUniqueId, newStudentDoc);
        gradeStudents.push(newStudentDoc);
        sheetStudentsCreated++;
        totalStudentsCreated++;
        totalEnrollmentsCreated++;

        console.log(`  ➕ [NEW STUDENT] ${targetUniqueId}: "${item.fullName}" (Age: ${item.age}, Phone: ${item.phone})`);
      } else {
        // Check for updates to existing student
        const updates = {};
        const { firstName, fatherName, grandfatherName } = splitFullName(item.fullName);

        // Update phone if missing or provided in Excel
        if (item.phone && (!matchedStudent.Phone_Number || matchedStudent.Phone_Number.trim() === "")) {
          updates.Phone_Number = item.phone;
        }
        // Update age if missing
        if (item.age && (matchedStudent.Age === null || matchedStudent.Age === undefined)) {
          updates.Age = item.age;
        }
        // Update sex if missing
        if (item.sex && (!matchedStudent.Sex || matchedStudent.Sex.trim() === "")) {
          updates.Sex = item.sex;
        }
        // Update grandfather name if Excel provided a more complete name
        if (grandfatherName && (!matchedStudent.Grandfather_Name || matchedStudent.Grandfather_Name.trim() === "")) {
          updates.Grandfather_Name = grandfatherName;
          updates.Full_Name = `${matchedStudent.First_Name} ${matchedStudent.Father_Name} ${grandfatherName}`.trim();
        }

        if (Object.keys(updates).length > 0) {
          updates.updatedAt = nowIso;
          if (!DRY_RUN) {
            await studentsCol.updateOne({ _id: matchedStudent._id }, { $set: updates });
          }
          Object.assign(matchedStudent, updates);
          sheetStudentsUpdated++;
          totalStudentsUpdated++;
          console.log(`  ✏ [UPDATED] ${matchedStudent.Unique_ID} (${matchedStudent.Full_Name}): ${JSON.stringify(updates)}`);
        }
      }

      // 3. Prepare attendance operations for this student
      for (const dc of dateColumns) {
        const mark = normalize(item.row[dc.col]);
        if (!mark) continue; // Empty cell = no mark recorded

        let status = null;
        let present = false;
        let hasPermission = false;

        if (mark.startsWith("አለ")) {
          status = "Present";
          present = true;
          hasPermission = false;
        } else if (mark.startsWith("ቀሪ")) {
          status = "Absent";
          present = false;
          hasPermission = false;
        } else if (mark.startsWith("ፍቃድ")) {
          status = "Permission";
          present = false;
          hasPermission = true;
        }

        if (status) {
          sheetAttendanceUpsertOps.push({
            updateOne: {
              filter: {
                studentId: matchedStudent._id,
                date: dc.iso,
              },
              update: {
                $set: {
                  studentId: matchedStudent._id,
                  studentUniqueId: matchedStudent.Unique_ID,
                  date: dc.iso,
                  ethiopianDate: dc.ethStr,
                  status,
                  present,
                  hasPermission,
                  reason: hasPermission ? "ፍቃድ" : "",
                  Grade: cfg.gradeName,
                  academicYear: ACADEMIC_YEAR,
                  updatedAt: nowIso,
                },
                $setOnInsert: {
                  createdAt: nowIso,
                },
              },
              upsert: true,
            },
          });
        }
      }
    }

    // Execute bulkWrite for attendance in batches of 500
    const BATCH_SIZE = 500;
    let sheetUpsertedCount = 0;
    if (!DRY_RUN && sheetAttendanceUpsertOps.length > 0) {
      for (let i = 0; i < sheetAttendanceUpsertOps.length; i += BATCH_SIZE) {
        const batch = sheetAttendanceUpsertOps.slice(i, i + BATCH_SIZE);
        const res = await attendanceCol.bulkWrite(batch);
        sheetUpsertedCount += (res.upsertedCount + res.modifiedCount);
      }
    } else {
      sheetUpsertedCount = sheetAttendanceUpsertOps.length;
    }

    totalAttendanceUpserted += sheetAttendanceUpsertOps.length;

    const summary = {
      sheet: cfg.sheetName,
      grade: cfg.gradeName,
      studentsCreated: sheetStudentsCreated,
      studentsUpdated: sheetStudentsUpdated,
      attendanceMarks: sheetAttendanceUpsertOps.length,
    };
    gradeSummaries.push(summary);

    console.log(`\nSheet Summary: ${cfg.sheetName}`);
    console.log(`  - Students Created: ${sheetStudentsCreated}`);
    console.log(`  - Students Updated: ${sheetStudentsUpdated}`);
    console.log(`  - Attendance Marks Processed: ${sheetAttendanceUpsertOps.length}`);
  }

  console.log("\n=================================================================");
  console.log(`FINAL SEEDING REPORT (${DRY_RUN ? "DRY-RUN SIMULATION" : "LIVE DATABASE SEEDED"})`);
  console.log("=================================================================");
  console.table(gradeSummaries);
  console.log(`Total Students Created:    ${totalStudentsCreated}`);
  console.log(`Total Students Updated:    ${totalStudentsUpdated}`);
  console.log(`Total Enrollments Created: ${totalEnrollmentsCreated}`);
  console.log(`Total Attendance Records:  ${totalAttendanceUpserted}`);
  console.log("=================================================================\n");

  await client.close();
}

main().catch((err) => {
  console.error("❌ Fatal Error in seeder script:", err);
  process.exit(1);
});
