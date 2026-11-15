// src/lib/scheduleService.ts
// Server-only scheduling and conflict-detection service.
import { ObjectId, type Db } from "mongodb";
import type { ScheduleSession, ScheduleStatus } from "./models";

export function timesOverlap(startA: string, endA: string, startB: string, endB: string): boolean {
  return startA < endB && endA > startB;
}

export function validateTimeWindow(startTime: string, endTime: string): { valid: boolean; error?: string } {
  const s = String(startTime || "").trim();
  const e = String(endTime || "").trim();
  if (!s || !e) {
    return { valid: false, error: "Start time and end time are required" };
  }
  if (s >= e) {
    return { valid: false, error: "Session start time must be before end time" };
  }
  return { valid: true };
}

export interface ScheduleConflictCheckInput {
  sessionId?: string | ObjectId;
  date: string;
  startTime: string;
  endTime: string;
  grade?: string;
  grades?: string[];
  teacherIds?: string[];
  primaryTeacherId?: string;
  assignedTeacherId?: string;
  classSessionId?: string;
  status?: ScheduleStatus | string;
}

export interface ScheduleConflictResult {
  hasConflict: boolean;
  type?: "teacher" | "grade";
  message?: string;
  conflictingSession?: ScheduleSession;
}

/**
 * Detects whether a proposed schedule session conflicts with any existing active sessions.
 * Cancelled sessions are ignored.
 * Self-updates are excluded.
 * Legitimate joint sessions sharing the same classSessionId are exempted from grade conflicts.
 */
export async function detectScheduleConflict(
  input: ScheduleConflictCheckInput,
  db: Db,
): Promise<ScheduleConflictResult> {
  if (input.status === "cancelled") {
    return { hasConflict: false };
  }

  const timeValidation = validateTimeWindow(input.startTime, input.endTime);
  if (!timeValidation.valid) {
    return { hasConflict: true, message: timeValidation.error };
  }

  const targetDate = String(input.date).trim();
  const targetStart = String(input.startTime).trim();
  const targetEnd = String(input.endTime).trim();

  // Normalized target teachers
  const targetTeachers = new Set<string>();
  if (input.assignedTeacherId?.trim()) targetTeachers.add(input.assignedTeacherId.trim());
  if (input.primaryTeacherId?.trim()) targetTeachers.add(input.primaryTeacherId.trim());
  if (Array.isArray(input.teacherIds)) {
    input.teacherIds.forEach((t) => {
      const trimmed = String(t || "").trim();
      if (trimmed) targetTeachers.add(trimmed);
    });
  }

  // Normalized target grades
  const targetGrades = new Set<string>();
  if (input.grade?.trim()) targetGrades.add(input.grade.trim());
  if (Array.isArray(input.grades)) {
    input.grades.forEach((g) => {
      const trimmed = String(g || "").trim();
      if (trimmed) targetGrades.add(trimmed);
    });
  }

  const query: Record<string, unknown> = {
    date: targetDate,
    status: { $ne: "cancelled" },
  };

  if (input.sessionId) {
    const objId =
      typeof input.sessionId === "string" && ObjectId.isValid(input.sessionId)
        ? new ObjectId(input.sessionId)
        : input.sessionId;
    query._id = { $ne: objId };
  }

  const activeSessions = await db
    .collection<ScheduleSession>("schedules")
    .find(query)
    .toArray();

  for (const existing of activeSessions) {
    if (!timesOverlap(targetStart, targetEnd, existing.startTime, existing.endTime)) {
      continue;
    }

    // 1. Check Teacher conflict
    if (targetTeachers.size > 0) {
      const existingTeachers = new Set<string>();
      if (existing.assignedTeacherId?.trim()) existingTeachers.add(existing.assignedTeacherId.trim());
      if (existing.primaryTeacherId?.trim()) existingTeachers.add(existing.primaryTeacherId.trim());
      if (Array.isArray(existing.teacherIds)) {
        existing.teacherIds.forEach((t: string) => {
          const trimmed = String(t || "").trim();
          if (trimmed) existingTeachers.add(trimmed);
        });
      }

      for (const teacherId of targetTeachers) {
        if (existingTeachers.has(teacherId)) {
          return {
            hasConflict: true,
            type: "teacher",
            message: `Teacher conflict: Teacher (${teacherId}) is already scheduled for another session on ${targetDate} (${existing.startTime} - ${existing.endTime}) for ${existing.grade}.`,
            conflictingSession: existing,
          };
        }
      }
    }

    // 2. Check Grade conflict
    // Legitimate joint session exemption: if both share the exact same classSessionId
    if (
      input.classSessionId &&
      existing.classSessionId &&
      String(input.classSessionId) === String(existing.classSessionId)
    ) {
      continue;
    }

    const existingGrades = new Set<string>();
    if (existing.grade?.trim()) existingGrades.add(existing.grade.trim());
    if (Array.isArray(existing.grades)) {
      existing.grades.forEach((g) => {
        const trimmed = String(g || "").trim();
        if (trimmed) existingGrades.add(trimmed);
      });
    }

    for (const g of targetGrades) {
      if (existingGrades.has(g)) {
        return {
          hasConflict: true,
          type: "grade",
          message: `Schedule conflict: ${g} already has an active session on ${targetDate} (${existing.startTime} - ${existing.endTime}) overlapping with this time slot.`,
          conflictingSession: existing,
        };
      }
    }
  }

  return { hasConflict: false };
}
