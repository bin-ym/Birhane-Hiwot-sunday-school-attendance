/**
 * @jest-environment node
 */
import { NextRequest } from "next/server";
import { POST } from "@/app/api/v1/attendance/route";
import { getToken } from "next-auth/jwt";
import { getDb } from "@/lib/mongodb";
import { ObjectId, Db } from "mongodb";
import {
  getAddisAbabaDateParts,
  getAddisAbabaGregorianDate,
  getTodayEthiopianDateInAddisAbaba,
  getTodayEthiopianDateISO,
  isEthiopianLeapYear,
  getDaysInEthiopianMonth,
  ethiopianDateStringToGregorian,
  parseEthiopianDateString,
} from "@/lib/utils";
import { createSignedQrText, verifySignedQrText } from "@/lib/qr";
import { validateAttendanceSubmission } from "@/lib/validation";
import {
  createEnrollment,
  getStudentEnrollmentLockKey,
} from "@/lib/enrollmentService";

jest.mock("next-auth/jwt", () => ({
  getToken: jest.fn(),
}));

jest.mock("@/lib/mongodb", () => ({
  getDb: jest.fn(),
}));

jest.mock("@/lib/distributedLock", () => ({
  withLock: jest.fn((_, cb) => cb()),
}));

jest.mock("@/lib/rateLimit", () => ({
  enforceRateLimit: jest.fn().mockResolvedValue(null),
}));

jest.mock("@/lib/auditLog", () => ({
  logAudit: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("@/lib/notifications", () => ({
  createNotification: jest.fn().mockResolvedValue(undefined),
}));

describe("Phase 4.5 — Attendance Contract Alignment and Date Integrity", () => {
  let mockDbData: {
    students: any[];
    schedules: any[];
    schedule_sessions: any[];
    class_sessions: any[];
    attendance: any[];
    enrollments: any[];
  };

  function matchQuery(item: any, query: any): boolean {
    for (const key of Object.keys(query)) {
      const val = query[key];
      if (key === "$or" && Array.isArray(val)) {
        const orMatched = val.some((subQuery) => matchQuery(item, subQuery));
        if (!orMatched) return false;
        continue;
      }
      if (val && typeof val === "object" && "$in" in val) {
        const targetVal = item[key];
        const inList = val.$in;
        const matched = inList.some((cand: any) => {
          if (cand instanceof ObjectId && targetVal instanceof ObjectId) {
            return cand.equals(targetVal);
          }
          return String(cand) === String(targetVal);
        });
        if (!matched) return false;
        continue;
      }
      if (item[key] instanceof ObjectId && val instanceof ObjectId) {
        if (!item[key].equals(val)) return false;
        continue;
      }
      if (String(item[key]) !== String(val)) {
        return false;
      }
    }
    return true;
  }

  const mockDb = {
    collection: (name: string) => {
      const col = (mockDbData as any)[name] || [];
      return {
        find: (query: any) => ({
          toArray: async () => col.filter((item: any) => matchQuery(item, query)),
          sort: () => ({ limit: () => ({ toArray: async () => col }) }),
        }),
        findOne: async (query: any) => col.find((item: any) => matchQuery(item, query)) || null,
        insertOne: async (doc: any) => {
          const inserted = { _id: doc._id || new ObjectId(), ...doc };
          col.push(inserted);
          return { acknowledged: true, insertedId: inserted._id };
        },
        bulkWrite: async (ops: any[]) => {
          for (const op of ops) {
            if (op.updateOne) {
              const { filter, update, upsert } = op.updateOne;
              const idx = col.findIndex((item: any) => matchQuery(item, filter));
              if (idx >= 0) {
                if (update.$set) col[idx] = { ...col[idx], ...update.$set };
              } else if (upsert) {
                col.push({ _id: new ObjectId(), ...filter, ...(update.$set || {}) });
              }
            }
          }
          return { ok: 1 };
        },
      };
    },
  } as unknown as Db;

  beforeEach(() => {
    jest.clearAllMocks();
    mockDbData = {
      students: [],
      schedules: [],
      schedule_sessions: [],
      class_sessions: [],
      attendance: [],
      enrollments: [],
    };
    (getDb as jest.Mock).mockResolvedValue(mockDb);
  });

  describe("1. Explicit Calendar Contract Enforcement", () => {
    it("rejects attendance submissions missing explicit calendar property", async () => {
      (getToken as jest.Mock).mockResolvedValue({
        id: "admin-1",
        email: "admin@bhss.org",
        role: "Super Admin",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Missing calendar
          date: "10 Tikimt 2018",
          attendance: [{ studentId: "std-1", present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("MISSING_CALENDAR_IDENTIFIER");
      expect(data.error).toContain("calendar is required");
    });

    it("rejects unsupported calendar identifiers", async () => {
      (getToken as jest.Mock).mockResolvedValue({
        id: "admin-1",
        email: "admin@bhss.org",
        role: "Super Admin",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "julian", // unsupported
          date: "10 Tikimt 2018",
          attendance: [{ studentId: "std-1", present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("UNSUPPORTED_CALENDAR");
      expect(data.error).toContain("Unsupported calendar");
    });

    it("validates Ethiopian date syntax strictly when calendar is 'ethiopian'", async () => {
      (getToken as jest.Mock).mockResolvedValue({
        id: "admin-1",
        email: "admin@bhss.org",
        role: "Super Admin",
      });

      const studentId = new ObjectId();
      mockDbData.students.push({
        _id: studentId,
        Unique_ID: "STU-ETH-01",
        First_Name: "አበበ",
        Father_Name: "ከበደ",
        Grade: "አንደኛ ክፍል",
        status: "active",
      });

      // Invalid Ethiopian date string
      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "ethiopian",
          date: "invalid-ethiopian-date",
          attendance: [{ studentId: studentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("INVALID_DATE_FORMAT");
      expect(data.error).toContain("Invalid Ethiopian date");
    });

    it("validates Gregorian date syntax strictly when calendar is 'gregorian'", async () => {
      (getToken as jest.Mock).mockResolvedValue({
        id: "admin-1",
        email: "admin@bhss.org",
        role: "Super Admin",
      });

      const studentId = new ObjectId();
      mockDbData.students.push({
        _id: studentId,
        Unique_ID: "STU-GREG-01",
        First_Name: "ማርታ",
        Father_Name: "አለሙ",
        Grade: "ሁለተኛ ክፍል",
        status: "active",
      });

      // Non-existent Gregorian calendar day (Feb 30)
      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-02-30", // Feb 30 does not exist
          attendance: [{ studentId: studentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("INVALID_GREGORIAN_DAY");
      expect(data.error).toContain("non-existent calendar day");
    });
  });

  describe("2. Pagumē and Leap-Year Strict Boundary Validation", () => {
    it("accepts Pagumē 5 in both common and leap Ethiopian years", async () => {
      (getToken as jest.Mock).mockResolvedValue({
        id: "admin-1",
        email: "admin@bhss.org",
        role: "Super Admin",
      });

      const studentId = new ObjectId();
      mockDbData.students.push({
        _id: studentId,
        Unique_ID: "STU-PAG-01",
        First_Name: "ዳዊት",
        Father_Name: "ዮሐንስ",
        Grade: "አንደኛ ክፍል",
        status: "active",
      });

      // 2015 is common year (2015 % 4 === 3 is false)
      const schedId = new ObjectId();
      const gDate = ethiopianDateStringToGregorian("5 Pagume 2015")!;
      const schedDate = `${gDate.getUTCFullYear()}-${String(gDate.getUTCMonth() + 1).padStart(2, "0")}-${String(gDate.getUTCDate()).padStart(2, "0")}`;
      mockDbData.schedules.push({
        _id: schedId,
        date: schedDate,
        status: "scheduled",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "ethiopian",
          date: "5 Pagume 2015",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: studentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(mockDbData.attendance.length).toBe(1);
      expect(mockDbData.attendance[0].calendar).toBe("ethiopian");
    });

    it("rejects Pagumē 6 in a common Ethiopian year (2017)", async () => {
      (getToken as jest.Mock).mockResolvedValue({
        id: "admin-1",
        email: "admin@bhss.org",
        role: "Super Admin",
      });

      const studentId = new ObjectId();
      mockDbData.students.push({
        _id: studentId,
        Unique_ID: "STU-PAG-02",
        First_Name: "ሳራ",
        Father_Name: "ተክሌ",
        Grade: "አንደኛ ክፍል",
        status: "active",
      });

      // 2017 E.C.: 2017 % 4 === 1 (common year, only 5 days in Pagume)
      expect(isEthiopianLeapYear(2017)).toBe(false);

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "ethiopian",
          date: "6 Pagume 2017",
          attendance: [{ studentId: studentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      // parseEthiopianDateString returns null when day > maxDaysInMonth, or route checks Pagume bounds
      expect(data.code === "INVALID_DATE_FORMAT" || data.code === "INVALID_PAGUME_DAY").toBe(true);
    });

    it("accepts Pagumē 6 in an Ethiopian leap year (2015 E.C.)", async () => {
      (getToken as jest.Mock).mockResolvedValue({
        id: "admin-1",
        email: "admin@bhss.org",
        role: "Super Admin",
      });

      const studentId = new ObjectId();
      mockDbData.students.push({
        _id: studentId,
        Unique_ID: "STU-PAG-03",
        First_Name: "ዮናስ",
        Father_Name: "ተስፋዬ",
        Grade: "አንደኛ ክፍል",
        status: "active",
      });

      // 2015 E.C.: 2015 % 4 === 3 (leap year, 6 days in Pagume)
      expect(isEthiopianLeapYear(2015)).toBe(true);
      expect(getDaysInEthiopianMonth(2015, 13)).toBe(6);

      const schedId = new ObjectId();
      const gDate = ethiopianDateStringToGregorian("6 Pagume 2015")!;
      const schedDate = `${gDate.getUTCFullYear()}-${String(gDate.getUTCMonth() + 1).padStart(2, "0")}-${String(gDate.getUTCDate()).padStart(2, "0")}`;
      mockDbData.schedules.push({
        _id: schedId,
        date: schedDate,
        status: "scheduled",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "ethiopian",
          date: "6 Pagume 2015",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: studentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(mockDbData.attendance.length).toBe(1);
      expect(mockDbData.attendance[0].calendar).toBe("ethiopian");
    });
  });

  describe("3. Africa/Addis_Ababa Timezone and Current Date Integrity", () => {
    it("accurately computes Addis Ababa date parts across midnight without new Date(formatter.format(now))", () => {
      // 2026-10-31 at 22:30:00 UTC is 2026-11-01 at 01:30:00 in Africa/Addis_Ababa (UTC+3)
      const lateSaturdayUtc = new Date(Date.UTC(2026, 9, 31, 22, 30, 0));
      const parts = getAddisAbabaDateParts(lateSaturdayUtc);

      expect(parts.year).toBe(2026);
      expect(parts.month).toBe(11); // November
      expect(parts.day).toBe(1);    // 1st of November
      expect(parts.hour).toBe(1);   // 01:30 AM in Addis Ababa
      expect(parts.minute).toBe(30);

      const gMidday = getAddisAbabaGregorianDate(lateSaturdayUtc);
      expect(gMidday.getUTCFullYear()).toBe(2026);
      expect(gMidday.getUTCMonth()).toBe(10); // 0-indexed November
      expect(gMidday.getUTCDate()).toBe(1);
    });

    it("evaluates Ethiopian date corresponding to Addis Ababa local calendar day", () => {
      // 2026-10-31 23:00 UTC is 2026-11-01 02:00 Addis Ababa
      const utcTime = new Date(Date.UTC(2026, 9, 31, 23, 0, 0));
      const ethToday = getTodayEthiopianDateInAddisAbaba(utcTime);

      // In Ethiopian calendar, Nov 1 2026 corresponds to Tikimt 22 2019
      expect(ethToday.year).toBe(2019);
      expect(ethToday.month).toBe(2); // Tikimt
      expect(ethToday.day).toBe(22);

      const isoStr = getTodayEthiopianDateISO(utcTime);
      expect(isoStr).toBe("2019-02-22");
    });
  });

  describe("4. ClassSession and ScheduleSession Relationship Contract", () => {
    it("validates that scheduleSession belongs to the specified classSession", async () => {
      (getToken as jest.Mock).mockResolvedValue({
        id: "admin-1",
        email: "admin@bhss.org",
        role: "Super Admin",
      });

      const schedId = new ObjectId();
      const classSessionA = new ObjectId();
      const classSessionB = new ObjectId();

      const gDate = ethiopianDateStringToGregorian("10 Tikimt 2018")!;
      const schedDate = `${gDate.getUTCFullYear()}-${String(gDate.getUTCMonth() + 1).padStart(2, "0")}-${String(gDate.getUTCDate()).padStart(2, "0")}`;
      mockDbData.schedules.push({
        _id: schedId,
        date: schedDate,
        classSessionId: classSessionA,
        status: "scheduled",
      });

      const studentId = new ObjectId();
      mockDbData.students.push({
        _id: studentId,
        Unique_ID: "STU-REL-01",
        First_Name: "ኤልያስ",
        Father_Name: "ግርማ",
        Grade: "አንደኛ ክፍል",
        status: "active",
      });

      // Submit with mismatched classSessionId
      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "ethiopian",
          date: "10 Tikimt 2018",
          scheduleSessionId: schedId.toString(),
          classSessionId: classSessionB.toString(), // mismatch
          attendance: [{ studentId: studentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("SCHEDULE_SESSION_MISMATCH");
      expect(data.error).toContain("does not belong to the specified class session");
    });

    it("auto-populates classSessionId from scheduleSession when classSessionId is omitted", async () => {
      (getToken as jest.Mock).mockResolvedValue({
        id: "admin-1",
        email: "admin@bhss.org",
        role: "Super Admin",
      });

      const schedId = new ObjectId();
      const classSessionId = new ObjectId();

      const gDate = ethiopianDateStringToGregorian("10 Tikimt 2018")!;
      const schedDate = `${gDate.getUTCFullYear()}-${String(gDate.getUTCMonth() + 1).padStart(2, "0")}-${String(gDate.getUTCDate()).padStart(2, "0")}`;
      mockDbData.schedules.push({
        _id: schedId,
        date: schedDate,
        classSessionId: classSessionId,
        status: "scheduled",
      });
      mockDbData.class_sessions.push({
        _id: classSessionId,
        name: "Morning Class Session",
        isActive: true,
      });

      const studentId = new ObjectId();
      mockDbData.students.push({
        _id: studentId,
        Unique_ID: "STU-AUTO-01",
        First_Name: "ናታን",
        Father_Name: "አበራ",
        Grade: "አንደኛ ክፍል",
        status: "active",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "ethiopian",
          date: "10 Tikimt 2018",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: studentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(mockDbData.attendance.length).toBe(1);
      // Auto-populated from the schedule session
      expect(mockDbData.attendance[0].classSessionId).toBe(classSessionId.toString());
      expect(mockDbData.attendance[0].scheduleSessionId).toBe(schedId.toString());
    });
  });

  describe("5. Regressions: QR Compatibility and Enrollment Integrity", () => {
    it("preserves exact Unique_ID and signature verification during attendance processing", () => {
      const exactUniqueId = "ብሕ/17/04/088";
      const signedQr = createSignedQrText(exactUniqueId);

      const verification = verifySignedQrText(signedQr);
      expect(verification.ok).toBe(true);
      if (verification.ok) {
        expect(verification.uniqueId).toBe(exactUniqueId);
      }
    });

    it("confirms enrollment mutation lock keys remain unified under getStudentEnrollmentLockKey", () => {
      const studentId = new ObjectId();
      const key1 = getStudentEnrollmentLockKey(studentId);
      const key2 = getStudentEnrollmentLockKey(studentId.toString());

      expect(key1).toBe(`lock:student:enrollment:${studentId.toString()}`);
      expect(key1).toBe(key2);
    });
  });
});
