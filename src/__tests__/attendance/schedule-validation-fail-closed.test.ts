/**
 * @jest-environment node
 */
import { NextRequest } from "next/server";
import { POST } from "@/app/api/v1/attendance/route";
import { getToken } from "next-auth/jwt";
import { getDb } from "@/lib/mongodb";
import { ObjectId, Db } from "mongodb";
import {
  ethiopianDateStringToGregorian,
} from "@/lib/utils";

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

describe("Phase 4.7 Stage 1 — Schedule Lookup Correction & Fail-Closed Validation", () => {
  let mockDbData: {
    students: any[];
    schedules: any[];
    schedule_sessions: any[];
    class_sessions: any[];
    attendance: any[];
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
        findOne: async (query: any) =>
          col.find((item: any) => matchQuery(item, query)) || null,
        insertOne: async (doc: any) => {
          const inserted = { _id: doc._id || new ObjectId(), ...doc };
          col.push(inserted);
          return { acknowledged: true, insertedId: inserted._id };
        },
        bulkWrite: async (ops: any[]) => {
          let upsertedCount = 0;
          let modifiedCount = 0;
          for (const op of ops) {
            if (op.updateOne) {
              const { filter, update, upsert } = op.updateOne;
              const idx = col.findIndex((item: any) => matchQuery(item, filter));
              if (idx >= 0) {
                if (update.$set) col[idx] = { ...col[idx], ...update.$set };
                modifiedCount++;
              } else if (upsert) {
                col.push({
                  _id: new ObjectId(),
                  ...filter,
                  ...(update.$set || {}),
                });
                upsertedCount++;
              }
            }
          }
          return {
            ok: 1,
            upsertedCount,
            modifiedCount,
          };
        },
      };
    },
  } as unknown as Db;

  const validStudentId = new ObjectId();

  beforeEach(() => {
    jest.clearAllMocks();
    mockDbData = {
      students: [
        {
          _id: validStudentId,
          Unique_ID: "STU-VAL-01",
          First_Name: "አቤል",
          Father_Name: "ተክሉ",
          Grade: "አንደኛ ክፍል",
          status: "active",
        },
      ],
      schedules: [],
      schedule_sessions: [],
      class_sessions: [],
      attendance: [],
    };
    (getDb as jest.Mock).mockResolvedValue(mockDb);
    (getToken as jest.Mock).mockResolvedValue({
      id: "admin-1",
      email: "admin@bhss.org",
      role: "Super Admin",
    });
  });

  describe("1. Mandatory scheduleSessionId Enforcement", () => {
    it("rejects attendance submissions when scheduleSessionId is completely omitted", async () => {
      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          // scheduleSessionId omitted
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("SCHEDULE_SESSION_REQUIRED");
      expect(data.error).toContain("scheduleSessionId is required");
    });

    it("rejects attendance submissions when scheduleSessionId is empty or whitespace", async () => {
      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: "   ",
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("SCHEDULE_SESSION_REQUIRED");
    });

    it("enforces mandatory scheduleSessionId even for Super Admin role (no unscoped bypass)", async () => {
      (getToken as jest.Mock).mockResolvedValue({
        id: "super-admin-root",
        email: "superadmin@bhss.org",
        role: "Super Admin",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          allowUnscheduled: true, // Prohibited bypass attempt
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("SCHEDULE_SESSION_REQUIRED");
    });
  });

  describe("2. Schedule ObjectId Validation (Hex Format)", () => {
    it("rejects 12-byte ASCII non-hex scheduleSessionId strings", async () => {
      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: "123456789012", // 12 ASCII chars, not 24 hex
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("INVALID_SCHEDULE_SESSION_ID");
      expect(data.error).toContain("valid 24-character hexadecimal");
    });

    it("rejects arbitrary non-hex scheduleSessionId strings", async () => {
      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: "invalid-schedule-hex-id-zz",
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("INVALID_SCHEDULE_SESSION_ID");
    });
  });

  describe("3. Correct Collection Query & Fail-Closed Schedule Lookup", () => {
    it("fails closed with SCHEDULE_NOT_FOUND when schedule does not exist in 'schedules'", async () => {
      const nonExistentSchedId = new ObjectId();

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: nonExistentSchedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("SCHEDULE_NOT_FOUND");
      expect(data.error).toContain(`Schedule not found: "${nonExistentSchedId.toString()}"`);
      // Proves no attendance was persisted
      expect(mockDbData.attendance.length).toBe(0);
    });

    it("fails closed when schedule exists only in legacy 'schedule_sessions' and not 'schedules'", async () => {
      const legacySchedId = new ObjectId();
      mockDbData.schedule_sessions.push({
        _id: legacySchedId,
        date: "2026-10-18",
        status: "scheduled",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: legacySchedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("SCHEDULE_NOT_FOUND");
      expect(mockDbData.attendance.length).toBe(0);
    });
  });

  describe("4. Schedule Status Eligibility Rules", () => {
    it("allows attendance submission for a schedule with status 'scheduled'", async () => {
      const schedId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "scheduled",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(mockDbData.attendance.length).toBe(1);
    });

    it("allows attendance submission for a schedule with status 'completed' (post-session corrections)", async () => {
      const schedId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "completed",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(mockDbData.attendance.length).toBe(1);
    });

    it("rejects attendance submission for a schedule with status 'cancelled'", async () => {
      const schedId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "cancelled",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("SCHEDULE_CANCELLED");
      expect(data.error).toContain("cancelled schedule session");
    });

    it("rejects attendance submission for a schedule with status 'unscheduled'", async () => {
      const schedId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "unscheduled",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("SCHEDULE_UNSCHEDULED");
      expect(data.error).toContain("unscheduled schedule session");
    });

    it("rejects attendance submission for a schedule with unsupported status (e.g. 'draft')", async () => {
      const schedId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "draft",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("SCHEDULE_INVALID_STATUS");
      expect(data.error).toContain("invalid or unsupported status \"draft\"");
    });
  });

  describe("5. Strict Date Validation & Comparison", () => {
    it("rejects malformed Gregorian date format with invalid characters", async () => {
      const schedId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "scheduled",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18abc",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("INVALID_GREGORIAN_DATE");
    });

    it("rejects Gregorian ISO timestamps exceeding timezone boundary +14:00 (e.g. +14:01, +15:00)", async () => {
      const schedId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "scheduled",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18T08:30:00+14:01",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("INVALID_GREGORIAN_DATE");
    });

    it("rejects impossible Gregorian calendar day (Feb 29 in non-leap year 2026)", async () => {
      const schedId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-02-28",
        status: "scheduled",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-02-29",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("INVALID_GREGORIAN_DAY");
    });

    it("rejects impossible Gregorian calendar day (April 31)", async () => {
      const schedId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-04-30",
        status: "scheduled",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-04-31",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("INVALID_GREGORIAN_DAY");
    });

    it("rejects attendance submission when submitted Gregorian date does not match schedule date", async () => {
      const schedId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "scheduled",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-19", // Mismatch
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("SCHEDULE_DATE_MISMATCH");
    });

    it("normalizes ISO timestamp to Addis Ababa (UTC+3) calendar date and matches schedule", async () => {
      const schedId = new ObjectId();
      // In UTC: 2026-10-18 22:30. In Addis Ababa (UTC+3): 2026-10-19 01:30.
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-19",
        status: "scheduled",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18T22:30:00Z",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(mockDbData.attendance.length).toBe(1);
    });

    it("converts Ethiopian date to canonical Gregorian and validates against schedule date", async () => {
      const schedId = new ObjectId();
      const gDate = ethiopianDateStringToGregorian("10 Tikimt 2018")!;
      const schedDate = `${gDate.getUTCFullYear()}-${String(gDate.getUTCMonth() + 1).padStart(2, "0")}-${String(gDate.getUTCDate()).padStart(2, "0")}`;

      mockDbData.schedules.push({
        _id: schedId,
        date: schedDate,
        status: "scheduled",
      });

      // Submit matching Ethiopian date
      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "ethiopian",
          date: "10 Tikimt 2018",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(mockDbData.attendance.length).toBe(1);
    });

    it("rejects Ethiopian submission when converted Gregorian date mismatches schedule date", async () => {
      const schedId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18", // Does not match 10 Tikimt 2018 (which is in 2025)
        status: "scheduled",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "ethiopian",
          date: "10 Tikimt 2018",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("SCHEDULE_DATE_MISMATCH");
    });
  });

  describe("6. Class-Session Relationship Matrix (Cases 1–6)", () => {
    it("rejects malformed request classSessionId with INVALID_CLASS_SESSION_ID", async () => {
      const schedId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "scheduled",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: schedId.toString(),
          classSessionId: "not-a-valid-hex-cs-id",
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("INVALID_CLASS_SESSION_ID");
    });

    it("rejects schedule with malformed stored classSessionId with CORRUPT_SCHEDULE_CLASS_SESSION_REFERENCE", async () => {
      const schedId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "scheduled",
        classSessionId: "corrupt_reference_123",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(500);
      expect(data.code).toBe("CORRUPT_SCHEDULE_CLASS_SESSION_REFERENCE");
    });

    it("Case 1 (Standalone): succeeds when neither schedule nor request specifies classSessionId", async () => {
      const schedId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "scheduled",
        // no classSessionId
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: schedId.toString(),
          // no classSessionId
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(mockDbData.attendance.length).toBe(1);
      expect(mockDbData.attendance[0].classSessionId).toBeUndefined();
    });

    it("Case 2 (Unverified): rejects when schedule is unlinked but request claims classSessionId", async () => {
      const schedId = new ObjectId();
      const claimedCsId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "scheduled",
        // no classSessionId
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: schedId.toString(),
          classSessionId: claimedCsId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("SCHEDULE_CLASS_SESSION_UNLINKED");
      expect(data.error).toContain("standalone and not linked");
    });

    it("Case 3 (Auto-populate): succeeds and auto-populates classSessionId when request omits it", async () => {
      const schedId = new ObjectId();
      const linkedCsId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "scheduled",
        classSessionId: linkedCsId.toString(),
      });
      mockDbData.class_sessions.push({
        _id: linkedCsId,
        name: "Morning Class Session",
        isActive: true,
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: schedId.toString(),
          // classSessionId omitted
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(mockDbData.attendance.length).toBe(1);
      expect(mockDbData.attendance[0].classSessionId).toBe(linkedCsId.toString());
    });

    it("Case 4 (Verified Match): succeeds when schedule and request classSessionId match", async () => {
      const schedId = new ObjectId();
      const linkedCsId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "scheduled",
        classSessionId: linkedCsId.toString(),
      });
      mockDbData.class_sessions.push({
        _id: linkedCsId,
        name: "Morning Class Session",
        isActive: true,
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: schedId.toString(),
          classSessionId: linkedCsId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(mockDbData.attendance.length).toBe(1);
      expect(mockDbData.attendance[0].classSessionId).toBe(linkedCsId.toString());
    });

    it("Case 5 (Mismatch): rejects when request classSessionId does not match schedule classSessionId", async () => {
      const schedId = new ObjectId();
      const linkedCsId = new ObjectId();
      const differentCsId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "scheduled",
        classSessionId: linkedCsId.toString(),
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: schedId.toString(),
          classSessionId: differentCsId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("SCHEDULE_SESSION_MISMATCH");
    });

    it("Case 6 (Dangling Reference): rejects when referenced class session document does not exist", async () => {
      const schedId = new ObjectId();
      const missingCsId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "scheduled",
        classSessionId: missingCsId.toString(),
      });
      // class_sessions collection does NOT contain missingCsId

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("CLASS_SESSION_NOT_FOUND");
    });

    it("Inactive Class Session: rejects when referenced class session is inactive (isActive: false)", async () => {
      const schedId = new ObjectId();
      const inactiveCsId = new ObjectId();
      mockDbData.schedules.push({
        _id: schedId,
        date: "2026-10-18",
        status: "scheduled",
        classSessionId: inactiveCsId.toString(),
      });
      mockDbData.class_sessions.push({
        _id: inactiveCsId,
        name: "Decommissioned Session",
        isActive: false,
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: "2026-10-18",
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: validStudentId.toString(), present: true }],
        }),
      });

      const res = await POST(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.code).toBe("CLASS_SESSION_INACTIVE");
      expect(data.error).toContain("is inactive");
    });
  });
});
