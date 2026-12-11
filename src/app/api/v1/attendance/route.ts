import { getDb } from "@/lib/mongodb";
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import {
  formatEthiopianDate,
  ethiopianDateStringToGregorian,
  parseEthiopianDateString,
  isEthiopianLeapYear,
  getAddisAbabaDateParts,
} from "@/lib/utils";
import { withLock } from "@/lib/distributedLock";
import { requireAuth, requireRole, sanitizeError } from "@/lib/apiAuth";
import { enforceRateLimit } from "@/lib/rateLimit";
import { logAudit } from "@/lib/auditLog";
import { createNotification } from "@/lib/notifications";
import { getCorsHeaders, handleCorsPreflight } from "@/lib/cors";
import { validateAttendanceSubmission } from "@/lib/validation";
import {
  resolveAttendanceRoster,
  detectCalendarType,
} from "@/lib/attendanceService";
import { isAttendanceAllowedForStudent } from "@/lib/studentLifecycleService";
import { syncAttendanceToGoogleSheet } from "@/lib/googleAttendanceSync";
import type { AttendanceSheetEntry } from "@/lib/googleAttendanceSync";

export async function OPTIONS(req: NextRequest) {
  return handleCorsPreflight(req);
}

export async function GET(req: NextRequest) {
  const cors = getCorsHeaders(req.headers.get("origin"));
  const { error } = await requireAuth(req);
  if (error) {
    Object.entries(cors).forEach(([k, v]) => error.headers.set(k, v));
    return error;
  }

  const rl = await enforceRateLimit(req, { maxRequests: 60, windowMs: 60_000 });
  if (rl) {
    Object.entries(cors).forEach(([k, v]) => rl.headers.set(k, v));
    return rl;
  }

  try {
    const db = await getDb();
    const url = new URL(req.url);
    const date = url.searchParams.get("date");
    const studentId = url.searchParams.get("studentId");
    const limitParam = url.searchParams.get("limit");
    const summary = url.searchParams.get("summary") === "true";
    const grades = url.searchParams.getAll("grade");
    const academicYear = url.searchParams.get("academicYear");
    const isRoster = url.searchParams.get("roster") === "true";

    if (isRoster && academicYear && date) {
      const roster = await resolveAttendanceRoster(
        {
          academicYear,
          date,
          grade: grades[0] || undefined,
          classSessionId: url.searchParams.get("classSessionId") || undefined,
          classification:
            (url.searchParams.get("classification") as any) || undefined,
          department: url.searchParams.get("department") || undefined,
          section: url.searchParams.get("section") || undefined,
        },
        db,
      );
      return NextResponse.json(roster, { status: 200, headers: cors });
    }

    const query: any = {};
    if (date) query.date = date;
    if (studentId) query.studentId = studentId;

    const collection = db.collection("attendance");

    // Per-grade scoping: attendance rows store a denormalized `Grade` (written
    // by POST and backfilled by scripts/backfill-attendance-grade.mjs). Use it
    // directly; for older rows lacking Grade, resolve student IDs — but only
    // when the result set is bounded, so a 100k-student grade never produces a
    // giant $in array per dashboard request.
    if (grades.length > 0) {
      query.Grade = { $in: grades };
      const limit = parseInt(limitParam || "0", 10);
      const hasOldRows =
        (await collection.countDocuments({ Grade: { $exists: false } }, { limit: 1 })) > 0;
      if (hasOldRows && (limit > 0 || summary)) {
        const studentFilter: any = { Grade: { $in: grades } };
        if (academicYear) studentFilter.Academic_Year = academicYear;
        const studentDocs = await db
          .collection("students")
          .find(studentFilter, { projection: { _id: 1 } })
          .toArray();
        const studentIds = studentDocs.map((s) => s._id.toString());
        if (studentIds.length === 0) {
          if (summary) return NextResponse.json({ total: 0, present: 0 }, { status: 200, headers: cors });
          return NextResponse.json([], { status: 200, headers: cors });
        }
        // Old rows have no Grade: match new rows via Grade OR old rows via studentId
        query.$or = [{ Grade: { $in: grades } }, { studentId: { $in: studentIds } }];
        delete query.Grade;
      }
    }

    // Summary mode: return counts only — used by dashboards instead of
    // downloading the entire attendance collection just to compute a rate.
    if (summary) {
      const [total, present] = await Promise.all([
        collection.countDocuments(query),
        collection.countDocuments({ ...query, present: true }),
      ]);
      return NextResponse.json({ total, present }, { status: 200, headers: cors });
    }

    // Hard cap on unbounded list requests — prevents a single dashboard from
    // dragging the whole collection over the wire at scale.
    const MAX_LIST_LIMIT = 10_000;
    let limit = parseInt(limitParam || "0", 10);
    if (limit <= 0 || limit > MAX_LIST_LIMIT) limit = MAX_LIST_LIMIT;
    const attendance = await collection
      .find(query)
      .sort({ _id: -1 })
      .limit(limit)
      .toArray();
    return NextResponse.json(attendance, { status: 200, headers: cors });
  } catch (err) {
    return NextResponse.json({ error: sanitizeError(err) }, { status: 500, headers: cors });
  }
}

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const GREGORIAN_DATE_ONLY_REGEX = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const STRICT_ISO_TIMESTAMP_REGEX =
  /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1[0-1]):[0-5]\d|-12:00|\+1[0-3]:[0-5]\d|\+14:00)$/;

export async function POST(req: NextRequest) {
  const cors = getCorsHeaders(req.headers.get("origin"));
  const { token, error } = await requireRole(req, "Super Admin", "HR Admin", "Attendance Facilitator");
  if (error) {
    Object.entries(cors).forEach(([k, v]) => error.headers.set(k, v));
    return error;
  }

  const rl = await enforceRateLimit(req, { maxRequests: 10, windowMs: 60_000 });
  if (rl) {
    Object.entries(cors).forEach(([k, v]) => rl.headers.set(k, v));
    return rl;
  }

  try {
    const payload = await req.json();
    const validation = validateAttendanceSubmission(payload);
    if (!validation.valid) {
      return NextResponse.json(
        { error: validation.error || "Invalid request data", code: validation.code },
        { status: 400, headers: cors },
      );
    }

    const { date, attendance, calendar, scheduleSessionId, classSessionId } = payload;
    const db = await getDb();
    const timestamp = new Date().toISOString();

    // 1. Calendar Contract Validation (explicit, no guessing)
    if (calendar !== "ethiopian" && calendar !== "gregorian") {
      return NextResponse.json(
        {
          error: "calendar is required and must be explicitly specified as 'ethiopian' or 'gregorian'.",
          code: "MISSING_CALENDAR_IDENTIFIER",
        },
        { status: 400, headers: cors },
      );
    }

    let isoUtcDate: string;
    let canonicalGregorianDate: string;

    if (calendar === "ethiopian") {
      const parsedEth = parseEthiopianDateString(date);
      if (!parsedEth) {
        return NextResponse.json(
          {
            error: `Invalid Ethiopian date "${date}". Must be a valid Ethiopian date string (e.g. "10 Tikimt 2018", "10/02/2018", or "2018-02-10").`,
            code: "INVALID_DATE_FORMAT",
          },
          { status: 400, headers: cors },
        );
      }
      if (parsedEth.month === 13) {
        const isLeap = isEthiopianLeapYear(parsedEth.year);
        const maxPagume = isLeap ? 6 : 5;
        if (parsedEth.day > maxPagume) {
          return NextResponse.json(
            {
              error: `Invalid Pagumē day ${parsedEth.day} for Ethiopian year ${parsedEth.year}. Year ${parsedEth.year} is ${isLeap ? "a leap" : "a common"} year with ${maxPagume} Pagumē days.`,
              code: "INVALID_PAGUME_DAY",
            },
            { status: 400, headers: cors },
          );
        }
      }
      const gDate = ethiopianDateStringToGregorian(date);
      if (!gDate || Number.isNaN(gDate.getTime())) {
        return NextResponse.json(
          {
            error: `Failed to convert Ethiopian date "${date}" to Gregorian reference.`,
            code: "ETHIOPIAN_DATE_CONVERSION_ERROR",
          },
          { status: 400, headers: cors },
        );
      }
      isoUtcDate = gDate.toISOString();
      const gy = gDate.getUTCFullYear();
      const gm = String(gDate.getUTCMonth() + 1).padStart(2, "0");
      const gd = String(gDate.getUTCDate()).padStart(2, "0");
      canonicalGregorianDate = `${gy}-${gm}-${gd}`;
    } else {
      // Gregorian calendar validation
      const trimmedDate = date.trim();
      const isDateOnly = GREGORIAN_DATE_ONLY_REGEX.test(trimmedDate);
      const isIsoTimestamp = STRICT_ISO_TIMESTAMP_REGEX.test(trimmedDate);

      if (!isDateOnly && !isIsoTimestamp) {
        return NextResponse.json(
          {
            error: `Invalid Gregorian date "${date}". Must be a valid date string (YYYY-MM-DD) or strict ISO timestamp.`,
            code: "INVALID_GREGORIAN_DATE",
          },
          { status: 400, headers: cors },
        );
      }

      let y: number;
      let m: number;
      let d: number;

      if (isDateOnly) {
        const match = trimmedDate.match(GREGORIAN_DATE_ONLY_REGEX)!;
        y = parseInt(match[1], 10);
        m = parseInt(match[2], 10);
        d = parseInt(match[3], 10);
      } else {
        const match = trimmedDate.match(STRICT_ISO_TIMESTAMP_REGEX)!;
        y = parseInt(match[1], 10);
        m = parseInt(match[2], 10);
        d = parseInt(match[3], 10);
      }

      const isLeapYear = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
      let maxDays: number;
      if (m === 2) {
        maxDays = isLeapYear ? 29 : 28;
      } else if (m === 4 || m === 6 || m === 9 || m === 11) {
        maxDays = 30;
      } else {
        maxDays = 31;
      }

      if (d > maxDays) {
        return NextResponse.json(
          {
            error: `Invalid Gregorian calendar date "${date}" (non-existent calendar day).`,
            code: "INVALID_GREGORIAN_DAY",
          },
          { status: 400, headers: cors },
        );
      }

      if (isDateOnly) {
        canonicalGregorianDate = trimmedDate;
        isoUtcDate = new Date(`${trimmedDate}T00:00:00.000Z`).toISOString();
      } else {
        const gDate = new Date(trimmedDate);
        if (Number.isNaN(gDate.getTime())) {
          return NextResponse.json(
            {
              error: `Invalid Gregorian date "${date}". Must be a valid ISO or Gregorian date string.`,
              code: "INVALID_GREGORIAN_DATE",
            },
            { status: 400, headers: cors },
          );
        }
        isoUtcDate = gDate.toISOString();
        const parts = getAddisAbabaDateParts(gDate);
        canonicalGregorianDate = `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
      }
    }

    // 2. Reject duplicate student IDs in submission payload
    const seenStudentIds = new Set<string>();
    for (const record of attendance) {
      const sId = String(record.studentId);
      if (seenStudentIds.has(sId)) {
        return NextResponse.json(
          {
            error: `Duplicate student ID "${sId}" in attendance submission.`,
            code: "DUPLICATE_STUDENT_IN_SUBMISSION",
          },
          { status: 400, headers: cors },
        );
      }
      seenStudentIds.add(sId);
    }

    // 3. Resolve session identifiers & check schedule session (Fail-Closed)
    if (
      !scheduleSessionId ||
      typeof scheduleSessionId !== "string" ||
      scheduleSessionId.trim().length === 0
    ) {
      return NextResponse.json(
        {
          error: "scheduleSessionId is required for attendance submission.",
          code: "SCHEDULE_SESSION_REQUIRED",
        },
        { status: 400, headers: cors },
      );
    }

    const cleanScheduleId = scheduleSessionId.trim();
    if (!OBJECT_ID_REGEX.test(cleanScheduleId)) {
      return NextResponse.json(
        {
          error: "scheduleSessionId must be a valid 24-character hexadecimal ObjectId string.",
          code: "INVALID_SCHEDULE_SESSION_ID",
        },
        { status: 400, headers: cors },
      );
    }

    const effectiveScheduleId = cleanScheduleId;

    const sched = await db.collection("schedules").findOne({
      _id: new ObjectId(cleanScheduleId),
    });

    if (!sched) {
      return NextResponse.json(
        {
          error: `Schedule not found: "${cleanScheduleId}".`,
          code: "SCHEDULE_NOT_FOUND",
        },
        { status: 400, headers: cors },
      );
    }

    if (sched.status === "cancelled") {
      return NextResponse.json(
        {
          error: "Attendance cannot be marked for a cancelled schedule session.",
          code: "SCHEDULE_CANCELLED",
        },
        { status: 400, headers: cors },
      );
    }

    if (sched.status === "unscheduled") {
      return NextResponse.json(
        {
          error: "Attendance cannot be marked for an unscheduled schedule session.",
          code: "SCHEDULE_UNSCHEDULED",
        },
        { status: 400, headers: cors },
      );
    }

    const allowedStatuses = ["scheduled", "completed"];
    if (!allowedStatuses.includes(sched.status)) {
      return NextResponse.json(
        {
          error: `Schedule has invalid or unsupported status "${sched.status}".`,
          code: "SCHEDULE_INVALID_STATUS",
        },
        { status: 400, headers: cors },
      );
    }

    if (sched.date !== canonicalGregorianDate) {
      return NextResponse.json(
        {
          error: `Schedule session date (${sched.date}) does not match submitted attendance date (${canonicalGregorianDate}).`,
          code: "SCHEDULE_DATE_MISMATCH",
        },
        { status: 400, headers: cors },
      );
    }

    let reqClassSessionId: string | undefined;
    if (classSessionId !== undefined && classSessionId !== null && classSessionId !== "") {
      if (typeof classSessionId !== "string" || !OBJECT_ID_REGEX.test(classSessionId.trim())) {
        return NextResponse.json(
          {
            error: "classSessionId must be a valid 24-character hexadecimal ObjectId string.",
            code: "INVALID_CLASS_SESSION_ID",
          },
          { status: 400, headers: cors },
        );
      }
      reqClassSessionId = classSessionId.trim().toLowerCase();
    }

    let schedClassSessionId: string | undefined;
    if (sched.classSessionId !== undefined && sched.classSessionId !== null && sched.classSessionId !== "") {
      const rawStoredCsId = String(sched.classSessionId).trim();
      if (!OBJECT_ID_REGEX.test(rawStoredCsId)) {
        return NextResponse.json(
          {
            error: `Schedule references an invalid or corrupt classSessionId "${rawStoredCsId}".`,
            code: "CORRUPT_SCHEDULE_CLASS_SESSION_REFERENCE",
          },
          { status: 500, headers: cors },
        );
      }
      schedClassSessionId = rawStoredCsId.toLowerCase();
    }

    let effectiveClassSessionId: string | undefined;

    // Six-Case Matrix:
    // Case 1: Neither schedule nor request has classSessionId (standalone) -> Allowed
    if (!schedClassSessionId && !reqClassSessionId) {
      effectiveClassSessionId = undefined;
    }
    // Case 2: Schedule has no classSessionId, but request claims one -> Rejected
    else if (!schedClassSessionId && reqClassSessionId) {
      return NextResponse.json(
        {
          error: "The referenced schedule is standalone and not linked to any class session.",
          code: "SCHEDULE_CLASS_SESSION_UNLINKED",
        },
        { status: 400, headers: cors },
      );
    }
    // Case 3: Schedule has classSessionId, request omits it -> Allowed, auto-populate
    else if (schedClassSessionId && !reqClassSessionId) {
      effectiveClassSessionId = schedClassSessionId;
    }
    // Case 4 & 5: Both have classSessionId -> Verify match
    else if (schedClassSessionId && reqClassSessionId) {
      if (schedClassSessionId !== reqClassSessionId) {
        return NextResponse.json(
          {
            error: "Schedule session does not belong to the specified class session.",
            code: "SCHEDULE_SESSION_MISMATCH",
          },
          { status: 400, headers: cors },
        );
      }
      effectiveClassSessionId = schedClassSessionId;
    }

    // Active & Existence check on class_sessions collection
    if (effectiveClassSessionId) {
      const csDoc = await db.collection("class_sessions").findOne({
        _id: new ObjectId(effectiveClassSessionId),
      });

      if (!csDoc) {
        return NextResponse.json(
          {
            error: `Class session not found: "${effectiveClassSessionId}".`,
            code: "CLASS_SESSION_NOT_FOUND",
          },
          { status: 400, headers: cors },
        );
      }

      if (csDoc.isActive !== true) {
        return NextResponse.json(
          {
            error: `Class session "${csDoc.name || effectiveClassSessionId}" is inactive. Attendance cannot be submitted for inactive class sessions.`,
            code: "CLASS_SESSION_INACTIVE",
          },
          { status: 400, headers: cors },
        );
      }
    }

    // 4. Enforce student existence, facilitator grade scoping, lifecycle & quarantine rules
    const studentIds = attendance.map((a: any) => String(a.studentId));
    const objectIds = studentIds
      .filter((id: string) => ObjectId.isValid(id))
      .map((id: string) => new ObjectId(id));

    const studentDocs = await db
      .collection("students")
      .find({
        $or: [
          ...(objectIds.length > 0 ? [{ _id: { $in: objectIds } }] : []),
          { Unique_ID: { $in: studentIds } },
        ],
      })
      .toArray();

    for (const record of attendance) {
      const recordDate = record.date || date;
      const matchedStudent = studentDocs.find(
        (s) =>
          s._id.toString() === record.studentId ||
          s.Unique_ID === record.studentId,
      );

      // Student existence check
      if (!matchedStudent) {
        return NextResponse.json(
          {
            error: `Student not found: "${record.studentId}".`,
            code: "STUDENT_NOT_FOUND",
          },
          { status: 400, headers: cors },
        );
      }

      // Facilitator grade scoping
      if (token.role === "Attendance Facilitator" && (token as any).grade) {
        const allowedGrades = Array.isArray((token as any).grade)
          ? (token as any).grade
          : [(token as any).grade];
        const studentGrade = record.grade || matchedStudent.Grade;
        if (studentGrade && !allowedGrades.includes(studentGrade)) {
          return NextResponse.json(
            {
              error: `You do not have permission to mark attendance for grade "${studentGrade}".`,
              code: "GRADE_SCOPE_RESTRICTED",
            },
            { status: 403, headers: cors },
          );
        }
      }

      // Lifecycle check
      const allowed = isAttendanceAllowedForStudent(matchedStudent, recordDate);
      if (!allowed) {
        const isQuarantined =
          matchedStudent.importStatus === "quarantined" ||
          matchedStudent.importStatus === "cancelled" ||
          matchedStudent.importStatus === "pending_review";
        const reasonMsg = isQuarantined
          ? `import status "${matchedStudent.importStatus}"`
          : `withdrawn student after effective date ${matchedStudent.statusEffectiveDate}`;
        return NextResponse.json(
          {
            error: `Attendance cannot be marked for student ${matchedStudent.First_Name} ${matchedStudent.Father_Name} (${matchedStudent.Unique_ID}) due to ${reasonMsg}.`,
            code: isQuarantined ? "STUDENT_QUARANTINED" : "STUDENT_WITHDRAWN",
          },
          { status: 400, headers: cors },
        );
      }
    }

    // 5. Serialize bulk marking per date/session so concurrent double-submits can't insert
    // duplicate attendance rows. Session-scoped upsert avoids overwriting different sessions.
    const lockKey = effectiveClassSessionId
      ? `lock:attendance:${date}:${effectiveClassSessionId}`
      : `lock:attendance:${date}`;

    const result = await withLock(
      lockKey,
      async () => {
        const operations = attendance.map((record: any) => {
          const recordDate = record.date || date;
          const resolvedSessionId = record.classSessionId || effectiveClassSessionId;
          const recordCalendar = record.calendar || calendar;
          const recordIsoUtcDate = record.isoUtcDate || isoUtcDate;

          const filter: Record<string, unknown> = {
            studentId: record.studentId,
            date: recordDate,
            ...(resolvedSessionId ? { classSessionId: resolvedSessionId } : {}),
          };

          return {
            updateOne: {
              filter,
              update: {
                $set: {
                  present: record.present,
                  hasPermission: record.hasPermission ?? false,
                  reason: record.reason || "",
                  markedBy:
                    record.markedBy ||
                    token.name ||
                    token.email ||
                    "Attendance Facilitator",
                  markedByRole: token.role || "Attendance Facilitator",
                  timestamp: record.timestamp || timestamp,
                  calendar: recordCalendar,
                  isoUtcDate: recordIsoUtcDate,
                  ...(record.grade ? { Grade: record.grade } : {}),
                  ...(resolvedSessionId
                    ? { classSessionId: resolvedSessionId }
                    : {}),
                  ...(record.scheduleSessionId || effectiveScheduleId
                    ? {
                        scheduleSessionId:
                          record.scheduleSessionId || effectiveScheduleId,
                      }
                    : {}),
                },
              },
              upsert: true,
            },
          };
        });
        return db.collection("attendance").bulkWrite(operations);
      },
      { ttlMs: 15_000, waitMs: 10_000 },
    );

    const studentById = new Map(
      studentDocs.map((student) => [student._id.toString(), student]),
    );
    const studentByUniqueId = new Map(
      studentDocs.map((student) => [student.Unique_ID, student]),
    );
    const sheetEntries: AttendanceSheetEntry[] = attendance.map((record: any) => {
      const student =
        studentById.get(String(record.studentId)) ||
        studentByUniqueId.get(String(record.studentId));
      return {
        studentId: student?._id.toString() || String(record.studentId),
        uniqueId: student?.Unique_ID,
        firstName: student?.First_Name,
        fatherName: student?.Father_Name,
        grandfatherName: student?.Grandfather_Name,
        date: record.date || date,
        calendar: record.calendar || calendar,
        present: record.present,
        hasPermission: record.hasPermission ?? false,
        reason: record.reason || "",
        markedBy:
          record.markedBy ||
          token.name ||
          token.email ||
          "Attendance Facilitator",
        timestamp: record.timestamp || timestamp,
        grade: record.grade || student?.Grade,
        classSessionId: record.classSessionId || effectiveClassSessionId,
        scheduleSessionId:
          record.scheduleSessionId || effectiveScheduleId,
      };
    });

    let sheetSync: { synced: boolean; rows?: number; message?: string };
    try {
      const rows = await withLock(
        "lock:google-sheet:attendance",
        () => syncAttendanceToGoogleSheet(sheetEntries),
        { ttlMs: 60_000, waitMs: 10_000 },
      );
      sheetSync = { synced: true, rows };
    } catch (sheetError) {
      console.error("Attendance was saved but Google Sheets sync failed:", sheetError);
      sheetSync = {
        synced: false,
        message:
          "Attendance was saved, but Google Sheets sync failed. Check the sheet permissions and retry the submission.",
      };
    }

    // Audit log
    logAudit({
      action: "update",
      collection: "attendance",
      userId: String(token.id || ""),
      userEmail: String(token.email || ""),
      userRole: String(token.role || ""),
      summary: `Attendance submitted for ${date}: ${result.upsertedCount} new, ${result.modifiedCount} updated`,
    });

    // Notify admins about attendance submission
    const total = result.upsertedCount + result.modifiedCount;
    if (total > 0) {
      createNotification({
        type: "attendance_submitted",
        title: "Attendance Submitted",
        message: `${String(token.name || token.email || "Facilitator")} submitted attendance for ${date} (${total} records).`,
        targetRoles: ["Super Admin", "HR Admin"],
        href: "/super-admin/reports",
      });
    }

    return NextResponse.json(
      {
        success: true,
        insertedCount: result.upsertedCount,
        updatedCount: result.modifiedCount,
        sheetSync,
      },
      { status: 200, headers: cors },
    );
  } catch (err) {
    return NextResponse.json({ error: sanitizeError(err) }, { status: 500, headers: cors });
  }
}