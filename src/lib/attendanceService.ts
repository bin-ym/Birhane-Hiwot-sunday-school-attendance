import { ObjectId, Db } from "mongodb";
import { getDb } from "@/lib/mongodb";
import {
  Attendance,
  Student,
  Enrollment,
  StudentClassification,
} from "@/lib/models";
import { isAttendanceAllowedForStudent } from "@/lib/studentLifecycleService";
import {
  ethiopianDateStringToGregorian,
  ETHIOPIAN_MONTHS,
  ETHIOPIAN_MONTHS_AMHARIC,
} from "@/lib/utils";

export interface ResolveAttendanceRosterOptions {
  academicYear: string;
  date: string;
  classSessionId?: string | ObjectId;
  grade?: string;
  classification?: StudentClassification;
  department?: string;
  section?: string;
}

export interface AttendanceRosterStudent {
  studentId: string;
  uniqueId: string;
  firstName: string;
  fatherName: string;
  grandfatherName?: string;
  gender?: string;
  grade: string;
  classification: string;
  classSessionId?: string;
  classSessionName?: string;
  section?: string | null;
  enrollmentId?: string;
  rosterSource: "enrollment" | "legacy_student";
  isEligible: boolean;
  lifecycleStatus: string;
  statusEffectiveDate?: string;
  importStatus?: string;
  hasConflict?: boolean;
  conflictReason?: string;
}

export interface AttendanceRosterResult {
  academicYear: string;
  date: string;
  totalStudents: number;
  eligibleCount: number;
  ineligibleCount: number;
  conflictCount: number;
  enrollmentSourceCount: number;
  legacySourceCount: number;
  students: AttendanceRosterStudent[];
}

function toObjectId(id: string | ObjectId, fieldName: string): ObjectId {
  if (id instanceof ObjectId) return id;
  if (!ObjectId.isValid(id)) {
    throw new Error(`Invalid ${fieldName}: ${id}`);
  }
  return new ObjectId(id);
}

/**
 * Resolves the official attendance roster for a specific date and academic year.
 * ARCHITECTURAL RULES:
 * 1. Primary Source: Active current-year enrollments (isCurrent: true, status: "active").
 * 2. Controlled Legacy Fallback: Only students with NO enrollment records for that academic year.
 * 3. Import Quarantine Exclusion: Records with importStatus in ["quarantined", "pending_review", "cancelled"]
 *    are strictly excluded.
 * 4. Educational Lifecycle Check: Students marked withdrawn/dropped/inactive/completed/archived
 *    are blocked after their statusEffectiveDate via isAttendanceAllowedForStudent().
 * 5. Strictly Read-Only: NEVER creates or modifies enrollment or student records during roster resolution.
 * 6. Deduplication: Ensures every student appears at most once.
 * 7. Dual ObjectId/string studentId compatibility.
 */
export async function resolveAttendanceRoster(
  options: ResolveAttendanceRosterOptions,
  db?: Db,
): Promise<AttendanceRosterResult> {
  const database = db ?? (await getDb());
  const academicYear = String(options.academicYear || "").trim();
  const date = String(options.date || "").trim();

  if (!academicYear) {
    throw new Error("academicYear is required to resolve attendance roster");
  }
  if (!date) {
    throw new Error("date is required to resolve attendance roster");
  }

  const enrollmentQuery: Record<string, unknown> = {
    academicYear,
    isCurrent: true,
    status: "active",
  };

  if (options.classSessionId) {
    enrollmentQuery.classSessionId = toObjectId(
      options.classSessionId,
      "classSessionId",
    );
  }
  if (options.grade) {
    enrollmentQuery.grade = options.grade;
  }
  if (options.classification) {
    enrollmentQuery.classification = options.classification;
  }
  if (options.section) {
    enrollmentQuery.section = options.section;
  }

  // 1. Fetch active enrollments
  const activeEnrollments = await database
    .collection<Enrollment>("enrollments")
    .find(enrollmentQuery)
    .sort({ grade: 1, uniqueId: 1 })
    .toArray();

  const enrolledStudentIds = activeEnrollments.map((e) => e.studentId);
  const enrolledStudentObjectIds = enrolledStudentIds
    .map((id) => (id instanceof ObjectId ? id : ObjectId.isValid(id) ? new ObjectId(id) : null))
    .filter((id): id is ObjectId => id !== null);

  const studentDocs =
    enrolledStudentObjectIds.length > 0
      ? await database
          .collection<Student>("students")
          .find({ _id: { $in: enrolledStudentObjectIds } })
          .toArray()
      : [];

  const studentMap = new Map<string, Student>();
  studentDocs.forEach((s) => {
    studentMap.set(s._id.toString(), s);
  });

  const rosterStudents: AttendanceRosterStudent[] = [];
  const processedStudentIds = new Set<string>();

  // Group enrollments by student to detect conflicts (multiple active enrollments in same year)
  const enrollmentsByStudent = new Map<string, Enrollment[]>();
  for (const enrollment of activeEnrollments) {
    const sIdStr = enrollment.studentId.toString();
    const list = enrollmentsByStudent.get(sIdStr) || [];
    list.push(enrollment);
    enrollmentsByStudent.set(sIdStr, list);
  }

  // Process enrolled students
  for (const enrollment of activeEnrollments) {
    const studentIdStr = enrollment.studentId.toString();
    if (processedStudentIds.has(studentIdStr)) continue;

    const student = studentMap.get(studentIdStr);
    if (!student) continue;

    // Check import quarantine status: quarantined/cancelled/pending_review are excluded
    const importStatus = student.importStatus?.toLowerCase();
    if (
      importStatus === "quarantined" ||
      importStatus === "cancelled" ||
      importStatus === "pending_review"
    ) {
      continue;
    }

    const isEligible = isAttendanceAllowedForStudent(student, date);

    const studentEnrollments = enrollmentsByStudent.get(studentIdStr) || [];
    const hasConflict = studentEnrollments.length > 1;
    const conflictReason = hasConflict
      ? `Multiple active enrollments (${studentEnrollments.length}) found for academic year ${academicYear}`
      : undefined;

    processedStudentIds.add(studentIdStr);
    rosterStudents.push({
      studentId: studentIdStr,
      uniqueId: student.Unique_ID || enrollment.uniqueId,
      firstName: student.First_Name,
      fatherName: student.Father_Name,
      grandfatherName: student.Grandfather_Name,
      gender: student.Sex,
      grade: enrollment.grade || student.Grade,
      classification: enrollment.classification || student.Classification || "Regular",
      classSessionId: enrollment.classSessionId?.toString() || student.classSessionId?.toString(),
      classSessionName: enrollment.classSessionName || student.classSessionName,
      section: enrollment.section,
      enrollmentId: enrollment._id?.toString(),
      rosterSource: "enrollment",
      isEligible,
      lifecycleStatus: student.status || "active",
      statusEffectiveDate: student.statusEffectiveDate,
      importStatus: student.importStatus,
      hasConflict,
      conflictReason,
    });
  }

  // 2. Controlled Legacy Fallback: Find students with NO enrollment records for this academic year
  const legacyStudentQuery: Record<string, unknown> = {
    Academic_Year: academicYear,
  };
  if (options.grade) {
    legacyStudentQuery.Grade = options.grade;
  }
  if (options.classSessionId) {
    legacyStudentQuery.classSessionId = toObjectId(
      options.classSessionId,
      "classSessionId",
    );
  }
  if (options.classification) {
    legacyStudentQuery.Classification = options.classification;
  }

  const legacyCandidates = await database
    .collection<Student>("students")
    .find(legacyStudentQuery)
    .sort({ Unique_ID: 1 })
    .toArray();

  for (const legacyStudent of legacyCandidates) {
    const sIdStr = legacyStudent._id.toString();
    if (processedStudentIds.has(sIdStr)) continue;

    // Verify student has NO enrollment records for this academic year
    const enrollmentCount = await database
      .collection<Enrollment>("enrollments")
      .countDocuments({
        $or: [
          { studentId: legacyStudent._id },
          { studentId: sIdStr as any },
        ],
        academicYear,
      });

    if (enrollmentCount > 0) {
      // Student has enrollment records for this year, so not eligible for legacy fallback
      continue;
    }

    // Exclude quarantined / cancelled / pending_review
    const importStatus = legacyStudent.importStatus?.toLowerCase();
    if (
      importStatus === "quarantined" ||
      importStatus === "cancelled" ||
      importStatus === "pending_review"
    ) {
      continue;
    }

    const isEligible = isAttendanceAllowedForStudent(legacyStudent, date);

    processedStudentIds.add(sIdStr);
    rosterStudents.push({
      studentId: sIdStr,
      uniqueId: legacyStudent.Unique_ID,
      firstName: legacyStudent.First_Name,
      fatherName: legacyStudent.Father_Name,
      grandfatherName: legacyStudent.Grandfather_Name,
      gender: legacyStudent.Sex,
      grade: legacyStudent.Grade,
      classification: legacyStudent.Classification || "Regular",
      classSessionId: legacyStudent.classSessionId?.toString(),
      classSessionName: legacyStudent.classSessionName,
      section: null,
      enrollmentId: undefined,
      rosterSource: "legacy_student",
      isEligible,
      lifecycleStatus: legacyStudent.status || "active",
      statusEffectiveDate: legacyStudent.statusEffectiveDate,
      importStatus: legacyStudent.importStatus,
    });
  }

  const enrollmentSourceCount = rosterStudents.filter(
    (s) => s.rosterSource === "enrollment",
  ).length;
  const legacySourceCount = rosterStudents.filter(
    (s) => s.rosterSource === "legacy_student",
  ).length;
  const eligibleCount = rosterStudents.filter((s) => s.isEligible).length;
  const ineligibleCount = rosterStudents.length - eligibleCount;
  const conflictCount = rosterStudents.filter((s) => s.hasConflict).length;

  return {
    academicYear,
    date,
    totalStudents: rosterStudents.length,
    eligibleCount,
    ineligibleCount,
    conflictCount,
    enrollmentSourceCount,
    legacySourceCount,
    students: rosterStudents,
  };
}

/**
 * Detects whether an attendance date string is in the Ethiopian or Gregorian calendar.
 * Preserves ambiguous historical ISO-like strings by honoring explicit calendar hints when available,
 * while detecting month names (Amharic or English) or 13th month Pagumē as unambiguously Ethiopian.
 */
export function detectCalendarType(
  dateStr: string,
  explicitCalendar?: "ethiopian" | "gregorian",
): "ethiopian" | "gregorian" {
  if (explicitCalendar === "ethiopian" || explicitCalendar === "gregorian") {
    return explicitCalendar;
  }
  const trimmed = dateStr.trim();
  if (
    ETHIOPIAN_MONTHS.some((m) => trimmed.toLowerCase().includes(m.toLowerCase())) ||
    ETHIOPIAN_MONTHS_AMHARIC.some((m) => trimmed.includes(m))
  ) {
    return "ethiopian";
  }
  const parts = trimmed.split(/[-/]/);
  if (parts.length === 3) {
    const month = parseInt(parts[1], 10);
    if (month === 13) return "ethiopian";
  }
  return "ethiopian";
}

/**
 * Builds canonical attendance record fields preserving Ethiopian calendar format,
 * ISO UTC timestamp, and canonical Gregorian UTC date.
 */
export function buildAttendanceRecordFields(
  record: {
    studentId: string;
    date: string;
    calendar?: "ethiopian" | "gregorian";
    present: boolean;
    hasPermission?: boolean;
    reason?: string;
    markedBy?: string;
    markedByRole?: string;
    grade?: string;
    classSessionId?: string | ObjectId;
    scheduleSessionId?: string | ObjectId;
  },
): Attendance {
  const dateStr = record.date.trim();
  const calendar = detectCalendarType(dateStr, record.calendar);
  let isoUtcDate: string;
  if (calendar === "ethiopian") {
    const gregorianDate = ethiopianDateStringToGregorian(dateStr);
    isoUtcDate =
      gregorianDate && !Number.isNaN(gregorianDate.getTime())
        ? gregorianDate.toISOString()
        : new Date().toISOString();
  } else {
    const gDate = new Date(dateStr);
    isoUtcDate =
      !Number.isNaN(gDate.getTime())
        ? gDate.toISOString()
        : new Date().toISOString();
  }

  return {
    studentId: record.studentId,
    date: dateStr,
    calendar,
    isoUtcDate,
    timestamp: new Date().toISOString(),
    present: record.present,
    hasPermission: record.hasPermission ?? false,
    reason: record.reason || "",
    markedBy: record.markedBy || "Attendance Facilitator",
    markedByRole: record.markedByRole || "Attendance Facilitator",
    Grade: record.grade,
    classSessionId: record.classSessionId,
    scheduleSessionId: record.scheduleSessionId,
  };
}
