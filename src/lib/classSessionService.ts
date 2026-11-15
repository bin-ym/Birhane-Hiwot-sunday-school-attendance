// src/lib/classSessionService.ts
// Server-only: interops with MongoDB. MUST NOT be imported into client components.
import { getDb } from "./mongodb";
import { ObjectId, type Filter } from "mongodb";
import type { ClassSession, ClassSessionDay, ClassSessionPeriod, StudentClassification } from "./models";
import {
  GRADE_DEFINITIONS,
  GRADES,
  GRADE_OPTIONS,
  type DepartmentName,
} from "./constants";
import { logAudit } from "./auditLog";

import { getGradeNumber } from "./utils";

export interface CreateClassSessionInput {
  academicYear: string;
  name: string;
  nameAmharic: string;
  dayOfWeek: ClassSessionDay;
  session: ClassSessionPeriod;
  startTime?: string;
  endTime?: string;
  grades?: string[];
  grade?: string; // legacy single grade fallback
  classification?: StudentClassification;
  department?: DepartmentName | string;
  teacherIds?: string[];
  primaryTeacherId?: string;
  assignedTeacherId?: string; // legacy single teacher fallback
  description?: string;
  capacity?: number;
  isActive?: boolean;
}

export function isCanonicalGrade(grade: string): boolean {
  if (!grade || typeof grade !== "string") return false;
  const trimmed = grade.trim();
  if (!trimmed) return false;
  if (GRADE_DEFINITIONS.some((d) => d.amharicName === trimmed || d.label === trimmed)) return true;
  if ((GRADES as readonly string[]).includes(trimmed)) return true;
  if (GRADE_OPTIONS.some((opt) => opt.value === trimmed || opt.label === trimmed)) return true;
  if (trimmed.toLowerCase() === "preschool" || trimmed === "ቅድመ መደበኛ") return true;
  if (trimmed.includes("ሰባተኛ ክፍል") || trimmed.includes("ስምንተኛ ክፍል")) return true;
  if (/^(?:Grade\s*)?([0-9]|1[0-2])$/i.test(trimmed)) return true;
  return false;
}

export function validateClassGrades(grades: string[]): {
  valid: boolean;
  error?: string;
  normalizedGrades: string[];
} {
  if (!Array.isArray(grades) || grades.length === 0) {
    return {
      valid: false,
      error: "At least one grade must be assigned to the class session",
      normalizedGrades: [],
    };
  }
  const seen = new Set<string>();
  const normalizedGrades: string[] = [];
  for (const g of grades) {
    const trimmed = String(g || "").trim();
    if (!trimmed) continue;
    if (!isCanonicalGrade(trimmed)) {
      return {
        valid: false,
        error: `Invalid grade '${trimmed}': must match canonical grade registry`,
        normalizedGrades: [],
      };
    }
    if (seen.has(trimmed)) {
      return {
        valid: false,
        error: `Duplicate grade '${trimmed}' in class session`,
        normalizedGrades: [],
      };
    }
    seen.add(trimmed);
    normalizedGrades.push(trimmed);
  }

  if (normalizedGrades.length === 0) {
    return {
      valid: false,
      error: "At least one valid grade must be assigned to the class session",
      normalizedGrades: [],
    };
  }

  return { valid: true, normalizedGrades };
}

export function normalizeClassTeachers(
  teacherIds?: string[],
  primaryTeacherId?: string,
  legacyTeacherId?: string,
): {
  teacherIds: string[];
  primaryTeacherId?: string;
} {
  const list: string[] = [];
  const seen = new Set<string>();

  const rawList =
    Array.isArray(teacherIds) && teacherIds.length > 0
      ? teacherIds
      : legacyTeacherId
      ? [legacyTeacherId]
      : [];

  for (const tid of rawList) {
    const trimmed = String(tid || "").trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      list.push(trimmed);
    }
  }

  let primary = primaryTeacherId ? String(primaryTeacherId).trim() : undefined;
  if (primary && !seen.has(primary)) {
    list.push(primary);
    seen.add(primary);
  }
  if (!primary && list.length > 0) {
    primary = list[0];
  }

  return { teacherIds: list, primaryTeacherId: primary };
}

export function serializeClassSession(session: ClassSession & { enrolledCount?: number }) {
  return {
    ...session,
    _id: session._id ? session._id.toString() : undefined,
    grades: Array.isArray(session.grades) ? session.grades : [],
    teacherIds: Array.isArray(session.teacherIds) ? session.teacherIds : [],
    primaryTeacherId: session.primaryTeacherId || (session.teacherIds && session.teacherIds[0]) || undefined,
    department: session.department || "Education",
    capacity: typeof session.capacity === "number" ? session.capacity : undefined,
    enrolledCount: session.enrolledCount,
    createdAt: session.createdAt?.toISOString(),
    updatedAt: session.updatedAt?.toISOString(),
  };
}

/**
 * Checks if a canonical or formatted grade is offered by a class session.
 * Handles Grade 7 explicitly in both Saturday and Sunday cohorts.
 */
export function isGradeOfferedBySession(
  sessionGrades: string[] | undefined,
  grade: string,
): boolean {
  if (!Array.isArray(sessionGrades) || sessionGrades.length === 0) return true;
  const targetGrade = String(grade || "").trim();
  const targetNum = getGradeNumber(targetGrade);

  return sessionGrades.some((g) => {
    const trimmed = String(g).trim();
    if (trimmed === targetGrade) return true;
    if (targetNum !== undefined && trimmed === String(targetNum)) return true;
    if (targetNum !== undefined && getGradeNumber(trimmed) === targetNum) return true;
    if (targetGrade.includes("7") && trimmed.includes("7")) return true;
    if (targetGrade.includes("ሰባተኛ") && trimmed.includes("7")) return true;
    if (
      targetGrade.toLowerCase().includes("preschool") &&
      trimmed.toLowerCase().includes("preschool")
    )
      return true;
    if (
      targetGrade.includes("ቅድመ") &&
      (trimmed.includes("ቅድመ") || trimmed.toLowerCase().includes("preschool"))
    )
      return true;
    return false;
  });
}

/**
 * Calculates currently active enrollments for a class session.
 */
export async function getSessionActiveEnrollmentCount(
  sessionId: string | ObjectId,
  academicYear?: string,
  db?: import("mongodb").Db,
): Promise<number> {
  const database = db ?? (await getDb());
  const objId = typeof sessionId === "string" ? new ObjectId(sessionId) : sessionId;
  const filter: Record<string, unknown> = {
    classSessionId: objId,
    status: { $in: ["active", "Active"] },
    isCurrent: { $ne: false },
  };
  if (academicYear) {
    filter.academicYear = String(academicYear).trim();
  }
  return database.collection("enrollments").countDocuments(filter);
}

/**
 * Canonical specifications for Sunday School sessions:
 * - Saturday Afternoon Children (ከሰዓት ህጻናት) -> Grades 5–7
 * - Sunday Morning Children (ጠዋት ህጻናት) -> Grades Preschool–4
 * - Sunday Afternoon Adults (ከሰዓት አዋቂ) -> Grades 7–12
 */
export const CANONICAL_CLASS_TEMPLATES: (CreateClassSessionInput & { grades: string[] })[] = [
  {
    academicYear: "",
    name: "Saturday Afternoon Children",
    nameAmharic: "ከሰዓት ህጻናት",
    dayOfWeek: "Saturday",
    session: "Afternoon",
    startTime: "14:00",
    endTime: "17:00",
    grades: [
      "5",
      "6",
      "7",
      "አምስተኛ ክፍል",
      "ስድስተኛ ክፍል",
      "ሰባተኛ ክፍል",
      "ሰባተኛ ክፍል ከሰዓት", // legacy compatibility
    ],
    classification: "Regular",
    department: "Education",
    description: "Saturday afternoon session for children in grades 5 through 7.",
    isActive: true,
  },
  {
    academicYear: "",
    name: "Sunday Morning Children",
    nameAmharic: "ጠዋት ህጻናት",
    dayOfWeek: "Sunday",
    session: "Morning",
    startTime: "08:00",
    endTime: "11:30",
    grades: [
      "Preschool",
      "1",
      "2",
      "3",
      "4",
      "ቅድመ መደበኛ",
      "አንደኛ ክፍል",
      "ሁለተኛ ክፍል",
      "ሦስተኛ ክፍል",
      "አራተኛ ክፍል",
    ],
    classification: "Regular",
    department: "Education",
    description: "Sunday morning session for young children (Preschool to Grade 4).",
    isActive: true,
  },
  {
    academicYear: "",
    name: "Sunday Afternoon Adults",
    nameAmharic: "ከሰዓት አዋቂ",
    dayOfWeek: "Sunday",
    session: "Afternoon",
    startTime: "13:30",
    endTime: "17:00",
    grades: [
      "7",
      "8",
      "9",
      "10",
      "11",
      "12",
      "ሰባተኛ ክፍል",
      "ሰባተኛ ክፍል ጥዋት", // legacy compatibility
      "ሰባተኛ ክፍል ከሰዓት", // legacy compatibility
      "ስምንተኛ ክፍል",
      "ዘጠነኛ ክፍል",
      "አስረኛ ክፍል",
      "አስራ አንደኛ ክፍል",
      "አስራ ሁለተኛ ክፍል",
    ],
    classification: "Regular",
    department: "Education",
    description: "Sunday afternoon session for mature youth and adults (Grades 7 to 12).",
    isActive: true,
  },
];

/**
 * Returns default classes template for an academic year.
 */
export function getDefaultClassTemplates(academicYear: string): CreateClassSessionInput[] {
  return CANONICAL_CLASS_TEMPLATES.map((t) => ({
    ...t,
    academicYear: String(academicYear),
  }));
}

/**
 * Ensures initial default class sessions exist for an academic year.
 * If none exist, seeds the 3 canonical templates into MongoDB.
 */
export async function ensureDefaultClassSessions(academicYear: string): Promise<void> {
  const db = await getDb();
  const count = await db.collection<ClassSession>("class_sessions").countDocuments({
    academicYear: String(academicYear),
  });

  if (count === 0) {
    const templates = getDefaultClassTemplates(academicYear);
    const now = new Date();
    const docs = templates.map((t) => ({
      ...t,
      isActive: t.isActive ?? true,
      classification: t.classification || "Regular",
      createdAt: now,
      updatedAt: now,
    }));
    await db.collection("class_sessions").insertMany(docs);
  }
}

/**
 * Retrieves class sessions matching filter criteria.
 * Auto-seeds the default 3 classes for the requested year if empty.
 */
export async function getClassSessions(options: {
  academicYear?: string;
  grade?: string;
  classification?: StudentClassification;
  activeOnly?: boolean;
  includeEnrolledCount?: boolean;
}): Promise<(ClassSession & { enrolledCount?: number })[]> {
  const db = await getDb();
  const query: Filter<ClassSession> = {};

  if (options.academicYear) {
    query.academicYear = String(options.academicYear);
    // Auto-seed defaults if brand new academic year
    await ensureDefaultClassSessions(options.academicYear);
  }

  if (options.classification) {
    query.classification = options.classification;
  }

  if (options.activeOnly !== false) {
    query.isActive = true;
  }

  if (options.grade) {
    query.grades = options.grade;
  }

  const sessions = await db
    .collection<ClassSession>("class_sessions")
    .find(query)
    .sort({ dayOfWeek: 1, session: 1, name: 1 })
    .toArray();

  if (options.includeEnrolledCount) {
    return Promise.all(
      sessions.map(async (s) => {
        const count = s._id
          ? await getSessionActiveEnrollmentCount(s._id, s.academicYear, db)
          : 0;
        return {
          ...s,
          enrolledCount: count,
        };
      }),
    );
  }

  return sessions;
}

export async function getClassSessionById(id: string | ObjectId): Promise<ClassSession | null> {
  const db = await getDb();
  const objId = typeof id === "string" ? new ObjectId(id) : id;
  return db.collection<ClassSession>("class_sessions").findOne({ _id: objId });
}

export async function createClassSession(
  input: CreateClassSessionInput,
  user?: { id?: string; email?: string; role?: string },
): Promise<ClassSession> {
  const db = await getDb();
  const now = new Date();

  const rawGrades =
    Array.isArray(input.grades) && input.grades.length > 0
      ? input.grades
      : input.grade
      ? [input.grade]
      : [];

  const gradeValidation = validateClassGrades(rawGrades);
  if (!gradeValidation.valid) {
    throw new Error(gradeValidation.error);
  }

  const { teacherIds, primaryTeacherId } = normalizeClassTeachers(
    input.teacherIds,
    input.primaryTeacherId,
    input.assignedTeacherId,
  );

  if (input.capacity !== undefined && (typeof input.capacity !== "number" || input.capacity < 0)) {
    throw new Error("Capacity must be a non-negative number");
  }

  const doc: ClassSession = {
    academicYear: String(input.academicYear).trim(),
    name: input.name.trim(),
    nameAmharic: input.nameAmharic.trim(),
    dayOfWeek: input.dayOfWeek,
    session: input.session,
    startTime: input.startTime?.trim() || "",
    endTime: input.endTime?.trim() || "",
    grades: gradeValidation.normalizedGrades,
    classification: input.classification || "Regular",
    department: input.department || "Education",
    teacherIds,
    primaryTeacherId,
    description: input.description?.trim() || "",
    capacity: typeof input.capacity === "number" ? input.capacity : undefined,
    isActive: input.isActive ?? true,
    createdAt: now,
    updatedAt: now,
  };

  const result = await db.collection<ClassSession>("class_sessions").insertOne(doc as any);
  doc._id = result.insertedId;

  if (user) {
    logAudit({
      action: "create",
      collection: "class_sessions",
      documentId: result.insertedId.toString(),
      userId: user.id || "system",
      userEmail: user.email || "system",
      userRole: user.role || "Super Admin",
      summary: `Created class session "${doc.name}" (${doc.nameAmharic}) for ${doc.academicYear} in ${doc.department}`,
    });
  }

  return doc;
}

export async function updateClassSession(
  id: string | ObjectId,
  input: Partial<CreateClassSessionInput>,
  user?: { id?: string; email?: string; role?: string },
): Promise<ClassSession | null> {
  const db = await getDb();
  const objId = typeof id === "string" ? new ObjectId(id) : id;
  const now = new Date();

  const updateFields: Record<string, unknown> = {
    updatedAt: now,
  };

  if (input.name !== undefined) updateFields.name = input.name.trim();
  if (input.nameAmharic !== undefined) updateFields.nameAmharic = input.nameAmharic.trim();
  if (input.dayOfWeek !== undefined) updateFields.dayOfWeek = input.dayOfWeek;
  if (input.session !== undefined) updateFields.session = input.session;
  if (input.startTime !== undefined) updateFields.startTime = input.startTime.trim();
  if (input.endTime !== undefined) updateFields.endTime = input.endTime.trim();
  if (input.classification !== undefined) updateFields.classification = input.classification;
  if (input.description !== undefined) updateFields.description = input.description.trim();
  if (input.isActive !== undefined) updateFields.isActive = input.isActive;
  if (input.academicYear !== undefined) updateFields.academicYear = String(input.academicYear).trim();

  if (input.grades !== undefined || input.grade !== undefined) {
    const rawGrades =
      Array.isArray(input.grades) && input.grades.length > 0
        ? input.grades
        : input.grade
        ? [input.grade]
        : [];
    const gradeValidation = validateClassGrades(rawGrades);
    if (!gradeValidation.valid) {
      throw new Error(gradeValidation.error);
    }
    updateFields.grades = gradeValidation.normalizedGrades;
  }

  if (
    input.teacherIds !== undefined ||
    input.primaryTeacherId !== undefined ||
    input.assignedTeacherId !== undefined
  ) {
    const { teacherIds, primaryTeacherId } = normalizeClassTeachers(
      input.teacherIds,
      input.primaryTeacherId,
      input.assignedTeacherId,
    );
    updateFields.teacherIds = teacherIds;
    updateFields.primaryTeacherId = primaryTeacherId;
  }

  if (input.department !== undefined) {
    updateFields.department = String(input.department).trim();
  }

  if (input.capacity !== undefined) {
    if (typeof input.capacity !== "number" || input.capacity < 0) {
      throw new Error("Capacity must be a non-negative number");
    }
    updateFields.capacity = input.capacity;
  }

  const result = await db.collection<ClassSession>("class_sessions").findOneAndUpdate(
    { _id: objId },
    { $set: updateFields },
    { returnDocument: "after" },
  );

  if (result && user) {
    logAudit({
      action: "update",
      collection: "class_sessions",
      documentId: objId.toString(),
      userId: user.id || "system",
      userEmail: user.email || "system",
      userRole: user.role || "Super Admin",
      summary: `Updated class session "${result.name}" (${result.nameAmharic})`,
    });
  }

  return result;
}

export async function deleteClassSession(
  id: string | ObjectId,
  user?: { id?: string; email?: string; role?: string },
): Promise<boolean> {
  const db = await getDb();
  const objId = typeof id === "string" ? new ObjectId(id) : id;

  const session = await db.collection<ClassSession>("class_sessions").findOne({ _id: objId });
  if (!session) return false;

  const result = await db.collection("class_sessions").deleteOne({ _id: objId });

  if (user) {
    logAudit({
      action: "delete",
      collection: "class_sessions",
      documentId: objId.toString(),
      userId: user.id || "system",
      userEmail: user.email || "system",
      userRole: user.role || "Super Admin",
      summary: `Deleted class session "${session.name}" (${session.nameAmharic})`,
    });
  }

  return result.deletedCount > 0;
}

// Re-export pure browser-safe utilities
export { inferClassMeetingDayForStudent } from "./classSessionUtils";


