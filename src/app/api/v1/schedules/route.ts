import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { requireAuth, sanitizeError } from "@/lib/apiAuth";
import { canAccess, normalizeRole, canManageScheduleForDepartment } from "@/lib/rbac";
import { ScheduleSession, ScheduleStatus } from "@/lib/models";
import { GRADES, CLASSIFICATION_GRADE_OPTIONS, StudentClassification } from "@/lib/constants";
import { logAudit } from "@/lib/auditLog";
import { getCorsHeaders, handleCorsPreflight } from "@/lib/cors";
import {
  validateTimeWindow,
  detectScheduleConflict,
} from "@/lib/scheduleService";

export async function OPTIONS(req: NextRequest) {
  return handleCorsPreflight(req);
}

export async function GET(req: NextRequest) {
  const cors = getCorsHeaders(req.headers.get("origin"));
  const { token, error } = await requireAuth(req);
  if (error) {
    Object.entries(cors).forEach(([k, v]) => error.headers.set(k, v));
    return error;
  }

  const role = normalizeRole(token.role);
  if (!role || !canAccess(role, "schedule:view")) {
    return NextResponse.json(
      { error: "Forbidden: insufficient schedule permissions" },
      { status: 403, headers: cors },
    );
  }

  try {
    const db = await getDb();
    const url = new URL(req.url);
    const academicYear = url.searchParams.get("academicYear");
    const semester = url.searchParams.get("semester");
    const department = url.searchParams.get("department");
    const grade = url.searchParams.get("grade");
    const date = url.searchParams.get("date");
    const status = url.searchParams.get("status");
    const classification = url.searchParams.get("classification");

    const query: Record<string, unknown> = {};

    if (academicYear) query.academicYear = academicYear;
    if (semester) query.semester = semester;
    if (date) query.date = date;
    if (status) query.status = status;

    if (classification && classification !== "All") {
      query.$or = [
        { classification },
        { classification: "All" },
        { classification: { $exists: false } },
      ];
    }

    // Role-based scoping
    if (role === "Attendance Facilitator" && token.grade) {
      const allowedGrades = Array.isArray(token.grade) ? token.grade : [token.grade];
      if (grade) {
        if (!allowedGrades.includes(grade)) {
          return NextResponse.json([], { status: 200 });
        }
        query.grade = grade;
      } else {
        query.grade = { $in: allowedGrades };
      }
    } else if (grade) {
      query.grade = grade;
    }

    if (role === "Education Admin") {
      query.department = { $in: ["Education", "General", "Sunday School"] };
    } else if (role === "HR Admin") {
      query.department = { $in: ["HR", "General", "Sunday School"] };
    } else if (department) {
      query.department = department;
    }

    const sessions = await db
      .collection<ScheduleSession>("schedules")
      .find(query)
      .sort({ date: 1, startTime: 1 })
      .toArray();

    // Fetch enrolled student count per grade for the current academic year
    const gradeCounts = await db
      .collection("enrollments")
      .aggregate<{ _id: string; count: number }>([
        { $match: { isCurrent: true, status: "active" } },
        { $group: { _id: "$grade", count: { $sum: 1 } } },
      ])
      .toArray();

    const countMap = new Map<string, number>();
    for (const gc of gradeCounts) {
      if (gc._id) countMap.set(gc._id, gc.count);
    }

    const enrichedSessions = sessions.map((s) => ({
      ...s,
      _id: s._id?.toString(),
      enrolledStudentsCount: countMap.get(s.grade) || 0,
    }));

    return NextResponse.json(
      { schedules: enrichedSessions },
      { status: 200, headers: cors },
    );
  } catch (err) {
    return NextResponse.json(
      { error: sanitizeError(err) },
      { status: 500, headers: cors },
    );
  }
}

export async function POST(req: NextRequest) {
  const { token, error } = await requireAuth(req);
  if (error) return error;

  const role = normalizeRole(token.role);
  if (!role || !canAccess(role, "schedule:write")) {
    return NextResponse.json(
      { error: "Forbidden: You do not have permission to create schedules" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const {
      academicYear,
      semester,
      department,
      classification = "All",
      grade,
      grades: rawGrades,
      classSessionId,
      section,
      date,
      sundayNumber,
      sundayName,
      startTime,
      endTime,
      status = "scheduled",
      topic,
      assignedTeacherId,
      assignedTeacherName,
      teacherIds: rawTeacherIds,
      primaryTeacherId: rawPrimaryTeacherId,
      notes,
      declareAllGrades,
    } = body;

    // A day can be declared for every grade without passing an explicit grade.
    const wantsAllGrades = declareAllGrades === true || grade === "All";
    const validStatuses: ScheduleStatus[] = ["scheduled", "completed", "cancelled"];
    const normalizedStatus: ScheduleStatus = validStatuses.includes(status)
      ? (status as ScheduleStatus)
      : "scheduled";
    const classificationValue = classification || "All";
    const sessionStart = startTime ? String(startTime).trim() : "08:30";
    const sessionEnd = endTime ? String(endTime).trim() : "11:30";

    if (
      !academicYear ||
      !semester ||
      !date ||
      (!wantsAllGrades && !grade && (!Array.isArray(rawGrades) || rawGrades.length === 0))
    ) {
      return NextResponse.json(
        { error: "Missing required fields: academicYear, semester, date, and a grade (or declareAllGrades)" },
        { status: 400 }
      );
    }

    const timeValidation = validateTimeWindow(sessionStart, sessionEnd);
    if (!timeValidation.valid) {
      return NextResponse.json({ error: timeValidation.error }, { status: 400 });
    }

    // Department boundary enforcement
    const resolvedDepartment = department || "Sunday School";
    if (!canManageScheduleForDepartment(role, resolvedDepartment)) {
      return NextResponse.json(
        { error: `Forbidden: You cannot manage schedules for the ${resolvedDepartment} department` },
        { status: 403 }
      );
    }

    const db = await getDb();

    // Check if declaring for ALL grades under this classification
    if (wantsAllGrades) {
      const gradesToApply =
        grade && grade !== "All"
          ? [String(grade).trim()]
          : classificationValue !== "All" &&
              CLASSIFICATION_GRADE_OPTIONS[classificationValue as StudentClassification]
            ? CLASSIFICATION_GRADE_OPTIONS[classificationValue as StudentClassification].map((g) => g.value)
            : [...GRADES];
      let affectedCount = 0;
      const now = new Date().toISOString();

      for (const targetGrade of gradesToApply) {
        const queryFilter: Record<string, unknown> = {
          date: String(date).trim(),
          grade: targetGrade,
          academicYear: String(academicYear).trim(),
        };

        if (classificationValue !== "All") {
          queryFilter.classification = classificationValue;
        }

        const existingCount = await db
          .collection("schedules")
          .countDocuments(queryFilter);

        if (existingCount > 0) {
          // Only change fields that were explicitly provided. In particular, declaring
          // "all classifications" must not erase each session's original classification.
          const update: Record<string, unknown> = {
            status: normalizedStatus,
            updatedAt: now,
          };
          if (classificationValue !== "All") update.classification = classificationValue;
          if (notes) update.notes = String(notes).trim();
          if (topic) update.topic = String(topic).trim();
          if (sundayName) update.sundayName = String(sundayName).trim();
          if (startTime) update.startTime = sessionStart;
          if (endTime) update.endTime = sessionEnd;
          if (assignedTeacherId) update.assignedTeacherId = String(assignedTeacherId);
          if (assignedTeacherName) update.assignedTeacherName = String(assignedTeacherName).trim();

          // Update every matching session (there can be one per classification).
          await db.collection("schedules").updateMany(queryFilter, { $set: update });
          affectedCount += existingCount;
        } else {
          await db.collection("schedules").insertOne({
            academicYear: String(academicYear).trim(),
            semester: String(semester).trim(),
            department: resolvedDepartment,
            classification: classificationValue,
            grade: targetGrade,
            grades: [targetGrade],
            date: String(date).trim(),
            sundayNumber: sundayNumber ? Number(sundayNumber) : undefined,
            sundayName: sundayName ? String(sundayName).trim() : undefined,
            startTime: sessionStart,
            endTime: sessionEnd,
            status: normalizedStatus,
            topic: topic ? String(topic).trim() : undefined,
            assignedTeacherId: assignedTeacherId ? String(assignedTeacherId) : undefined,
            assignedTeacherName: assignedTeacherName ? String(assignedTeacherName).trim() : undefined,
            assignedSchedulerId: String(token.id || ""),
            assignedSchedulerName: String(token.name || token.email || ""),
            notes: notes ? String(notes).trim() : undefined,
            createdAt: now,
            updatedAt: now,
          });
          affectedCount++;
        }
      }

      logAudit({
        action: "create",
        collection: "schedules",
        documentId: `bulk-${date}-${classificationValue}`,
        userId: String(token.id || ""),
        userEmail: String(token.email || ""),
        userRole: String(token.role || ""),
        summary: `Declared class status '${normalizedStatus}' for ${classificationValue} across all grades on ${date} (${affectedCount} sessions)`,
      });

      return NextResponse.json(
        {
          message: `Class status '${normalizedStatus}' applied to all grades for ${classificationValue} on ${date}`,
          affectedCount,
        },
        { status: 201 }
      );
    }

    // Single / joint grade schedule session
    const effectiveGrades = Array.isArray(rawGrades) && rawGrades.length > 0
      ? rawGrades.map((g: string) => String(g).trim()).filter(Boolean)
      : grade ? [String(grade).trim()] : [];
    const effectivePrimaryGrade = effectiveGrades.length > 0 ? effectiveGrades[0] : String(grade || "").trim();

    // Teacher normalization
    const teacherIdList: string[] = [];
    const seenTeachers = new Set<string>();
    const inputTeachers = Array.isArray(rawTeacherIds) && rawTeacherIds.length > 0
      ? rawTeacherIds
      : assignedTeacherId ? [assignedTeacherId] : [];
    for (const tid of inputTeachers) {
      const trimmed = String(tid || "").trim();
      if (trimmed && !seenTeachers.has(trimmed)) {
        seenTeachers.add(trimmed);
        teacherIdList.push(trimmed);
      }
    }
    let effectivePrimaryTeacher = rawPrimaryTeacherId ? String(rawPrimaryTeacherId).trim() : undefined;
    if (effectivePrimaryTeacher && !seenTeachers.has(effectivePrimaryTeacher)) {
      teacherIdList.push(effectivePrimaryTeacher);
      seenTeachers.add(effectivePrimaryTeacher);
    }
    if (!effectivePrimaryTeacher && teacherIdList.length > 0) {
      effectivePrimaryTeacher = teacherIdList[0];
    }

    // Conflict detection
    const conflict = await detectScheduleConflict(
      {
        date: String(date).trim(),
        startTime: sessionStart,
        endTime: sessionEnd,
        grade: effectivePrimaryGrade,
        grades: effectiveGrades,
        teacherIds: teacherIdList,
        primaryTeacherId: effectivePrimaryTeacher,
        assignedTeacherId: effectivePrimaryTeacher || (assignedTeacherId ? String(assignedTeacherId) : undefined),
        classSessionId: classSessionId ? String(classSessionId) : undefined,
        status: normalizedStatus,
      },
      db,
    );

    if (conflict.hasConflict) {
      return NextResponse.json({ error: conflict.message }, { status: 409 });
    }

    const newSession: ScheduleSession = {
      academicYear: String(academicYear).trim(),
      semester: String(semester).trim(),
      department: resolvedDepartment,
      classification: classificationValue,
      grade: effectivePrimaryGrade,
      grades: effectiveGrades,
      classSessionId: classSessionId ? String(classSessionId).trim() : undefined,
      section: section ? String(section).trim() : undefined,
      date: String(date).trim(),
      sundayNumber: sundayNumber ? Number(sundayNumber) : undefined,
      sundayName: sundayName ? String(sundayName).trim() : undefined,
      startTime: sessionStart,
      endTime: sessionEnd,
      status: normalizedStatus,
      topic: topic ? String(topic).trim() : undefined,
      assignedTeacherId: effectivePrimaryTeacher || (assignedTeacherId ? String(assignedTeacherId) : undefined),
      assignedTeacherName: assignedTeacherName ? String(assignedTeacherName).trim() : undefined,
      teacherIds: teacherIdList,
      primaryTeacherId: effectivePrimaryTeacher,
      assignedSchedulerId: String(token.id || ""),
      assignedSchedulerName: String(token.name || token.email || ""),
      notes: notes ? String(notes).trim() : undefined,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const result = await db.collection("schedules").insertOne(newSession);

    logAudit({
      action: "create",
      collection: "schedules",
      documentId: result.insertedId.toString(),
      userId: String(token.id || ""),
      userEmail: String(token.email || ""),
      userRole: String(token.role || ""),
      summary: `Created schedule session (${normalizedStatus}) for ${effectivePrimaryGrade} (${classificationValue}) on ${date} in ${resolvedDepartment}`,
    });

    return NextResponse.json(
      {
        message: "Schedule session created successfully",
        schedule: { ...newSession, _id: result.insertedId.toString() },
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json({ error: sanitizeError(err) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const { token, error } = await requireAuth(req);
  if (error) return error;

  const role = normalizeRole(token.role);
  if (!role || !canAccess(role, "schedule:write")) {
    return NextResponse.json({ error: "Forbidden: insufficient schedule permissions" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { id, ...updates } = body;

    if (!id || !ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid schedule ID" }, { status: 400 });
    }

    const db = await getDb();
    const existing = await db.collection<ScheduleSession>("schedules").findOne({
      _id: new ObjectId(id),
    });

    if (!existing) {
      return NextResponse.json({ error: "Schedule session not found" }, { status: 404 });
    }

    // Department boundary check
    const currentDept = existing.department || "Sunday School";
    if (!canManageScheduleForDepartment(role, currentDept)) {
      return NextResponse.json(
        { error: `Forbidden: You cannot modify schedules outside your department (${currentDept})` },
        { status: 403 }
      );
    }
    if (updates.department && !canManageScheduleForDepartment(role, updates.department)) {
      return NextResponse.json(
        { error: `Forbidden: You cannot move schedules to unauthorized department (${updates.department})` },
        { status: 403 }
      );
    }

    const targetDate = updates.date || existing.date;
    const targetGrade = updates.grade || existing.grade;
    const targetStart = updates.startTime || existing.startTime;
    const targetEnd = updates.endTime || existing.endTime;

    const timeValidation = validateTimeWindow(targetStart, targetEnd);
    if (!timeValidation.valid) {
      return NextResponse.json({ error: timeValidation.error }, { status: 400 });
    }

    const targetStatus = updates.status || existing.status;
    if (targetStatus !== "cancelled") {
      const conflict = await detectScheduleConflict(
        {
          sessionId: id,
          date: targetDate,
          startTime: targetStart,
          endTime: targetEnd,
          grade: targetGrade,
          grades: updates.grades || existing.grades,
          teacherIds: updates.teacherIds || existing.teacherIds,
          primaryTeacherId: updates.primaryTeacherId || existing.primaryTeacherId,
          assignedTeacherId: updates.assignedTeacherId || existing.assignedTeacherId,
          classSessionId: updates.classSessionId || existing.classSessionId,
          status: targetStatus,
        },
        db
      );

      if (conflict.hasConflict) {
        return NextResponse.json({ error: conflict.message }, { status: 409 });
      }
    }

    const setPayload: Record<string, unknown> = {
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    delete setPayload._id;

    await db.collection("schedules").updateOne(
      { _id: new ObjectId(id) },
      { $set: setPayload }
    );

    logAudit({
      action: "update",
      collection: "schedules",
      documentId: id,
      userId: String(token.id || ""),
      userEmail: String(token.email || ""),
      userRole: String(token.role || ""),
      summary: `Updated schedule session for ${targetGrade} on ${targetDate} (${Object.keys(updates).join(", ")})`,
    });

    return NextResponse.json({ message: "Schedule session updated successfully" }, { status: 200 });
  } catch (err) {
    return NextResponse.json({ error: sanitizeError(err) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const { token, error } = await requireAuth(req);
  if (error) return error;

  const role = normalizeRole(token.role);
  if (!role || !canAccess(role, "schedule:write")) {
    return NextResponse.json({ error: "Forbidden: insufficient schedule permissions" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { id } = body;

    if (!id || !ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid schedule ID" }, { status: 400 });
    }

    const db = await getDb();
    const existing = await db.collection<ScheduleSession>("schedules").findOne({
      _id: new ObjectId(id),
    });

    if (!existing) {
      return NextResponse.json({ error: "Schedule session not found" }, { status: 404 });
    }

    // Department boundary check
    const currentDept = existing.department || "Sunday School";
    if (!canManageScheduleForDepartment(role, currentDept)) {
      return NextResponse.json(
        { error: `Forbidden: You cannot delete schedules outside your department (${currentDept})` },
        { status: 403 }
      );
    }

    await db.collection("schedules").deleteOne({ _id: new ObjectId(id) });

    logAudit({
      action: "delete",
      collection: "schedules",
      documentId: id,
      userId: String(token.id || ""),
      userEmail: String(token.email || ""),
      userRole: String(token.role || ""),
      summary: `Deleted schedule session for ${existing.grade} on ${existing.date} (${existing.department})`,
    });

    return NextResponse.json({ message: "Schedule session deleted successfully" }, { status: 200 });
  } catch (err) {
    return NextResponse.json({ error: sanitizeError(err) }, { status: 500 });
  }
}
