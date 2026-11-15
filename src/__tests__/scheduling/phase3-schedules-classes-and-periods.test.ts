// src/__tests__/scheduling/phase3-schedules-classes-and-periods.test.ts
import {
  isCanonicalGrade,
  validateClassGrades,
  normalizeClassTeachers,
} from "@/lib/classSessionService";
import {
  timesOverlap,
  validateTimeWindow,
  detectScheduleConflict,
} from "@/lib/scheduleService";
import { canManageScheduleForDepartment } from "@/lib/rbac";
import { GRADE_DEFINITIONS, GRADES } from "@/lib/constants";
import { ObjectId } from "mongodb";

describe("Phase 3: ClassSession, ScheduleSession, Registration Periods & Scheduling", () => {
  describe("1. ClassSession Canonical Grade Registry Validation", () => {
    it("recognizes all 15 canonical grade registry items", () => {
      GRADE_DEFINITIONS.forEach((def) => {
        expect(isCanonicalGrade(def.amharicName)).toBe(true);
        expect(isCanonicalGrade(def.label)).toBe(true);
      });
    });

    it("recognizes numeric grade representations 0-12 and Preschool", () => {
      expect(isCanonicalGrade("0")).toBe(true);
      expect(isCanonicalGrade("7")).toBe(true);
      expect(isCanonicalGrade("12")).toBe(true);
      expect(isCanonicalGrade("Preschool")).toBe(true);
      expect(isCanonicalGrade("ቅድመ መደበኛ")).toBe(true);
    });

    it("rejects non-canonical or arbitrary grade names", () => {
      expect(isCanonicalGrade("Arbitrary Grade 99")).toBe(false);
      expect(isCanonicalGrade("Unknown-Class-XYZ")).toBe(false);
      expect(isCanonicalGrade("")).toBe(false);
    });

    it("validates joint class canonical grades and normalizes array", () => {
      const inputGrades = ["አንደኛ ክፍል", "ሁለተኛ ክፍል", "ሦስተኛ ክፍል"];
      const result = validateClassGrades(inputGrades);
      expect(result.valid).toBe(true);
      expect(result.normalizedGrades).toEqual(inputGrades);
    });

    it("rejects duplicate grades within a single class session", () => {
      const duplicateGrades = ["አንደኛ ክፍል", "አንደኛ ክፍል"];
      const result = validateClassGrades(duplicateGrades);
      expect(result.valid).toBe(false);
      expect(result.error).toContain("Duplicate grade");
    });

    it("rejects invalid grades in a joint class session", () => {
      const mixedGrades = ["አንደኛ ክፍል", "FakeGrade"];
      const result = validateClassGrades(mixedGrades);
      expect(result.valid).toBe(false);
      expect(result.error).toContain("Invalid grade 'FakeGrade'");
    });

    it("rejects empty grades array", () => {
      const result = validateClassGrades([]);
      expect(result.valid).toBe(false);
      expect(result.error).toContain("At least one grade must be assigned");
    });
  });

  describe("2. ClassSession Multi-Teacher Normalization & Legacy Fallback", () => {
    it("handles multiple teachers and defaults primary to first teacher", () => {
      const result = normalizeClassTeachers(["teacher-1", "teacher-2"]);
      expect(result.teacherIds).toEqual(["teacher-1", "teacher-2"]);
      expect(result.primaryTeacherId).toBe("teacher-1");
    });

    it("respects explicitly specified primary teacher and ensures it is in teacherIds", () => {
      const result = normalizeClassTeachers(["teacher-1"], "teacher-lead");
      expect(result.teacherIds).toContain("teacher-lead");
      expect(result.teacherIds).toContain("teacher-1");
      expect(result.primaryTeacherId).toBe("teacher-lead");
    });

    it("deduplicates teacher IDs", () => {
      const result = normalizeClassTeachers(["teacher-1", "teacher-1", "teacher-2"]);
      expect(result.teacherIds).toEqual(["teacher-1", "teacher-2"]);
    });

    it("handles legacy single assignedTeacherId fallback", () => {
      const result = normalizeClassTeachers(undefined, undefined, "legacy-teacher-99");
      expect(result.teacherIds).toEqual(["legacy-teacher-99"]);
      expect(result.primaryTeacherId).toBe("legacy-teacher-99");
    });
  });

  describe("3. ScheduleSession Time Window Validation", () => {
    it("accepts valid start time earlier than end time", () => {
      expect(validateTimeWindow("08:30", "11:30").valid).toBe(true);
      expect(validateTimeWindow("13:00", "15:00").valid).toBe(true);
    });

    it("rejects start time equal to end time", () => {
      const result = validateTimeWindow("08:30", "08:30");
      expect(result.valid).toBe(false);
      expect(result.error).toContain("start time must be before end time");
    });

    it("rejects start time after end time", () => {
      const result = validateTimeWindow("14:00", "11:30");
      expect(result.valid).toBe(false);
      expect(result.error).toContain("start time must be before end time");
    });

    it("rejects empty or missing time strings", () => {
      expect(validateTimeWindow("", "11:30").valid).toBe(false);
      expect(validateTimeWindow("08:30", "").valid).toBe(false);
    });

    it("timesOverlap accurately detects interval intersection", () => {
      // Overlapping: 09:00 - 11:00 and 10:00 - 12:00
      expect(timesOverlap("09:00", "11:00", "10:00", "12:00")).toBe(true);
      // Abutting: 08:30 - 10:00 and 10:00 - 11:30 (do NOT overlap)
      expect(timesOverlap("08:30", "10:00", "10:00", "11:30")).toBe(false);
      // Non-overlapping
      expect(timesOverlap("08:00", "09:00", "10:00", "11:00")).toBe(false);
    });
  });

  describe("4. ScheduleSession Conflict Detection", () => {
    const mockDb = (sessions: any[]) =>
      ({
        collection: () => ({
          find: (query: any) => ({
            toArray: async () => {
              return sessions.filter((s) => {
                if (query.date && s.date !== query.date) return false;
                if (query.status?.$ne && s.status === query.status.$ne) return false;
                if (query._id?.$ne && s._id?.toString() === query._id.$ne.toString()) return false;
                return true;
              });
            },
          }),
        }),
      } as any);

    it("detects Teacher Conflict when teacher is already booked in overlapping slot", async () => {
      const existingSession = {
        _id: new ObjectId(),
        date: "2018-02-15",
        startTime: "08:30",
        endTime: "10:30",
        grade: "አምስተኛ ክፍል",
        assignedTeacherId: "teacher-solomon",
        status: "scheduled",
      };

      const db = mockDb([existingSession]);

      const result = await detectScheduleConflict(
        {
          date: "2018-02-15",
          startTime: "09:30",
          endTime: "11:30",
          grade: "ስድስተኛ ክፍል",
          assignedTeacherId: "teacher-solomon",
        },
        db
      );

      expect(result.hasConflict).toBe(true);
      expect(result.type).toBe("teacher");
      expect(result.message).toContain("Teacher conflict");
    });

    it("detects Teacher Conflict in multi-teacher assignments", async () => {
      const existingSession = {
        _id: new ObjectId(),
        date: "2018-02-15",
        startTime: "08:30",
        endTime: "10:30",
        grade: "አምስተኛ ክፍል",
        teacherIds: ["teacher-alemu", "teacher-solomon"],
        status: "scheduled",
      };

      const db = mockDb([existingSession]);

      const result = await detectScheduleConflict(
        {
          date: "2018-02-15",
          startTime: "09:00",
          endTime: "11:00",
          grade: "ስድስተኛ ክፍል",
          primaryTeacherId: "teacher-solomon",
        },
        db
      );

      expect(result.hasConflict).toBe(true);
      expect(result.type).toBe("teacher");
    });

    it("detects Grade Conflict when same grade has overlapping session", async () => {
      const existingSession = {
        _id: new ObjectId(),
        date: "2018-02-15",
        startTime: "08:30",
        endTime: "10:30",
        grade: "አምስተኛ ክፍል",
        status: "scheduled",
      };

      const db = mockDb([existingSession]);

      const result = await detectScheduleConflict(
        {
          date: "2018-02-15",
          startTime: "09:30",
          endTime: "11:30",
          grade: "አምስተኛ ክፍል",
        },
        db
      );

      expect(result.hasConflict).toBe(true);
      expect(result.type).toBe("grade");
      expect(result.message).toContain("Schedule conflict");
    });

    it("detects Grade Conflict with joint class multiple grades", async () => {
      const existingSession = {
        _id: new ObjectId(),
        date: "2018-02-15",
        startTime: "08:30",
        endTime: "10:30",
        grade: "አምስተኛ ክፍል",
        grades: ["አምስተኛ ክፍል", "ስድስተኛ ክፍል"],
        status: "scheduled",
      };

      const db = mockDb([existingSession]);

      const result = await detectScheduleConflict(
        {
          date: "2018-02-15",
          startTime: "09:00",
          endTime: "11:00",
          grade: "ስድስተኛ ክፍል",
        },
        db
      );

      expect(result.hasConflict).toBe(true);
      expect(result.type).toBe("grade");
    });

    it("exempts legitimate joint session sharing the exact same classSessionId", async () => {
      const sharedClassId = "class-session-joint-5-6";
      const existingSession = {
        _id: new ObjectId(),
        classSessionId: sharedClassId,
        date: "2018-02-15",
        startTime: "08:30",
        endTime: "10:30",
        grade: "አምስተኛ ክፍል",
        status: "scheduled",
      };

      const db = mockDb([existingSession]);

      const result = await detectScheduleConflict(
        {
          classSessionId: sharedClassId,
          date: "2018-02-15",
          startTime: "08:30",
          endTime: "10:30",
          grade: "ስድስተኛ ክፍል",
        },
        db
      );

      expect(result.hasConflict).toBe(false);
    });

    it("ignores cancelled sessions during conflict detection", async () => {
      const cancelledSession = {
        _id: new ObjectId(),
        date: "2018-02-15",
        startTime: "08:30",
        endTime: "10:30",
        grade: "አምስተኛ ክፍል",
        assignedTeacherId: "teacher-solomon",
        status: "cancelled",
      };

      const db = mockDb([cancelledSession]);

      const result = await detectScheduleConflict(
        {
          date: "2018-02-15",
          startTime: "08:30",
          endTime: "10:30",
          grade: "አምስተኛ ክፍል",
          assignedTeacherId: "teacher-solomon",
        },
        db
      );

      expect(result.hasConflict).toBe(false);
    });

    it("allows non-overlapping sessions on the same date", async () => {
      const morningSession = {
        _id: new ObjectId(),
        date: "2018-02-15",
        startTime: "08:30",
        endTime: "10:00",
        grade: "አምስተኛ ክፍል",
        assignedTeacherId: "teacher-solomon",
        status: "scheduled",
      };

      const db = mockDb([morningSession]);

      const result = await detectScheduleConflict(
        {
          date: "2018-02-15",
          startTime: "10:00",
          endTime: "11:30",
          grade: "አምስተኛ ክፍል",
          assignedTeacherId: "teacher-solomon",
        },
        db
      );

      expect(result.hasConflict).toBe(false);
    });
  });

  describe("5. Department-Scoped Authorization Rules", () => {
    it("grants Super Admin global management authority across all departments", () => {
      expect(canManageScheduleForDepartment("Super Admin", "Education")).toBe(true);
      expect(canManageScheduleForDepartment("Super Admin", "HR")).toBe(true);
      expect(canManageScheduleForDepartment("Super Admin", "Sunday School")).toBe(true);
    });

    it("grants Schedule Manager global scheduling authority across all departments", () => {
      expect(canManageScheduleForDepartment("Schedule Manager", "Education")).toBe(true);
      expect(canManageScheduleForDepartment("Schedule Manager", "HR")).toBe(true);
      expect(canManageScheduleForDepartment("Schedule Manager", "Sunday School")).toBe(true);
    });

    it("restricts Education Admin to the Education department only", () => {
      expect(canManageScheduleForDepartment("Education Admin", "Education")).toBe(true);
      expect(canManageScheduleForDepartment("Education Admin", "HR")).toBe(false);
      expect(canManageScheduleForDepartment("Education Admin", "General")).toBe(false);
    });

    it("restricts HR Admin to the HR department only", () => {
      expect(canManageScheduleForDepartment("HR Admin", "HR")).toBe(true);
      expect(canManageScheduleForDepartment("HR Admin", "Education")).toBe(false);
      expect(canManageScheduleForDepartment("HR Admin", "Sunday School")).toBe(false);
    });

    it("blocks non-managerial roles from department schedule mutations", () => {
      expect(canManageScheduleForDepartment("Teacher", "Education")).toBe(false);
      expect(canManageScheduleForDepartment("Attendance Facilitator", "HR")).toBe(false);
      expect(canManageScheduleForDepartment("Education Facilitator", "Education")).toBe(false);
      expect(canManageScheduleForDepartment(undefined, "Education")).toBe(false);
    });
  });

  describe("6. Registration Periods Boundary Integrity", () => {
    function validateDates(s?: string, e?: string, c?: string): string | null {
      const start = String(s || "").trim();
      const end = String(e || "").trim();
      const closed = String(c || "").trim();
      if (start && end && start > end) return "Start Date must be on or before End Date";
      if (end && closed && end > closed) return "Registration Closed Date must be on or after End Date";
      if (start && closed && start > closed) return "Start Date must be on or before Registration Closed Date";
      return null;
    }

    it("validates chronological ordering: startDate <= endDate <= registrationClosedDate", () => {
      expect(validateDates("2018-01-01", "2018-02-01", "2018-02-15")).toBeNull();
      expect(validateDates("2018-01-01", "2018-01-01", "2018-01-01")).toBeNull();
    });

    it("rejects startDate after endDate", () => {
      const err = validateDates("2018-02-10", "2018-01-15", "2018-02-20");
      expect(err).toContain("Start Date must be on or before End Date");
    });

    it("rejects endDate after registrationClosedDate", () => {
      const err = validateDates("2018-01-01", "2018-02-15", "2018-02-01");
      expect(err).toContain("Registration Closed Date must be on or after End Date");
    });
  });
});
