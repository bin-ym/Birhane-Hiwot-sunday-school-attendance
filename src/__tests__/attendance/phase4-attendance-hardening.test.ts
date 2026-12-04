/**
 * @jest-environment node
 */
import { NextRequest } from "next/server";
import { POST } from "@/app/api/v1/attendance/route";
import { getToken } from "next-auth/jwt";
import { getDb } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { ethiopianDateStringToGregorian } from "@/lib/utils";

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

describe("Phase 4.1 — Attendance Submission Hardening and Integrity", () => {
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

  function createMockDb() {
    return {
      collection: (name: string) => ({
        find: (query: any = {}) => ({
          toArray: async () => {
            const list = (mockDbData as any)[name] || [];
            return list.filter((item: any) => matchQuery(item, query));
          },
        }),
        findOne: async (query: any) => {
          const list = (mockDbData as any)[name] || [];
          return list.find((item: any) => matchQuery(item, query)) || null;
        },
        bulkWrite: async (operations: any[]) => {
          const list = (mockDbData as any)[name] || [];
          let upsertedCount = 0;
          let modifiedCount = 0;
          for (const op of operations) {
            if (op.updateOne) {
              const { filter, update, upsert } = op.updateOne;
              const existing = list.find((item: any) => matchQuery(item, filter));
              if (existing) {
                if (update.$set) Object.assign(existing, update.$set);
                modifiedCount++;
              } else if (upsert) {
                const newDoc = {
                  _id: new ObjectId(),
                  ...filter,
                  ...(update.$set || {}),
                };
                list.push(newDoc);
                upsertedCount++;
              }
            }
          }
          return { upsertedCount, modifiedCount, acknowledged: true };
        },
      }),
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    mockDbData = {
      students: [],
      schedules: [],
      schedule_sessions: [],
      class_sessions: [],
      attendance: [],
    };
    (getDb as jest.Mock).mockResolvedValue(createMockDb());
  });

  it("1. rejects duplicate student IDs in the same submission array", async () => {
    (getToken as jest.Mock).mockResolvedValue({
      id: "u1",
      email: "admin@bhss.org",
      role: "Super Admin",
    });

    const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        calendar: "ethiopian",
        date: "2019-01-15",
        attendance: [
          { studentId: "student-1", present: true },
          { studentId: "student-1", present: false },
        ],
      }),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.code).toBe("DUPLICATE_STUDENT_IN_SUBMISSION");
    expect(data.error).toContain("Duplicate student ID");
  });

  it("2. rejects invalid attendance date formats", async () => {
    (getToken as jest.Mock).mockResolvedValue({
      id: "u1",
      email: "admin@bhss.org",
      role: "Super Admin",
    });

    const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        calendar: "ethiopian",
        date: "invalid-date-string-xyz",
        attendance: [{ studentId: "student-1", present: true }],
      }),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.code).toBe("INVALID_DATE_FORMAT");
  });

  it("3. rejects nonexistent student IDs with 400 STUDENT_NOT_FOUND", async () => {
    (getToken as jest.Mock).mockResolvedValue({
      id: "u1",
      email: "admin@bhss.org",
      role: "Super Admin",
    });

    const schedId = new ObjectId();
    const gDate = ethiopianDateStringToGregorian("2019-01-15")!;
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
        date: "2019-01-15",
        scheduleSessionId: schedId.toString(),
        attendance: [{ studentId: "nonexistent-id", present: true }],
      }),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.code).toBe("STUDENT_NOT_FOUND");
    expect(data.error).toContain("Student not found");
  });

  it("4. rejects attendance when schedule session date mismatches submitted date", async () => {
    (getToken as jest.Mock).mockResolvedValue({
      id: "u1",
      email: "admin@bhss.org",
      role: "Super Admin",
    });

    const schedId = new ObjectId();
    mockDbData.schedules.push({
      _id: schedId,
      date: "2027-01-01", // different date
      status: "scheduled",
    });

    const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        calendar: "ethiopian",
        date: "2019-01-15",
        scheduleSessionId: schedId.toString(),
        attendance: [{ studentId: "student-1", present: true }],
      }),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.code).toBe("SCHEDULE_DATE_MISMATCH");
    expect(data.error).toContain("Schedule session date");
  });

  it("5. rejects attendance when schedule session class session mismatches request class session", async () => {
    (getToken as jest.Mock).mockResolvedValue({
      id: "u1",
      email: "admin@bhss.org",
      role: "Super Admin",
    });

    const schedId = new ObjectId();
    const classSessionA = new ObjectId();
    const classSessionB = new ObjectId();

    const gDate = ethiopianDateStringToGregorian("2019-01-15")!;
    const schedDate = `${gDate.getUTCFullYear()}-${String(gDate.getUTCMonth() + 1).padStart(2, "0")}-${String(gDate.getUTCDate()).padStart(2, "0")}`;
    mockDbData.schedules.push({
      _id: schedId,
      date: schedDate,
      classSessionId: classSessionA,
      status: "scheduled",
    });

    const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        calendar: "ethiopian",
        date: "2019-01-15",
        scheduleSessionId: schedId.toString(),
        classSessionId: classSessionB.toString(), // mismatch
        attendance: [{ studentId: "student-1", present: true }],
      }),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.code).toBe("SCHEDULE_SESSION_MISMATCH");
  });

  it("6. rejects attendance for cancelled schedule sessions", async () => {
    (getToken as jest.Mock).mockResolvedValue({
      id: "u1",
      email: "admin@bhss.org",
      role: "Super Admin",
    });

    const schedId = new ObjectId();
    const gDate = ethiopianDateStringToGregorian("2019-01-15")!;
    const schedDate = `${gDate.getUTCFullYear()}-${String(gDate.getUTCMonth() + 1).padStart(2, "0")}-${String(gDate.getUTCDate()).padStart(2, "0")}`;
    mockDbData.schedules.push({
      _id: schedId,
      date: schedDate,
      status: "cancelled",
    });

    const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        calendar: "ethiopian",
        date: "2019-01-15",
        scheduleSessionId: schedId.toString(),
        attendance: [{ studentId: "student-1", present: true }],
      }),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.code).toBe("SCHEDULE_CANCELLED");
  });

  it("7. blocks facilitator when student grade is outside allowed facilitator grade scope", async () => {
    (getToken as jest.Mock).mockResolvedValue({
      id: "fac-1",
      email: "facilitator@bhss.org",
      role: "Attendance Facilitator",
      grade: ["አምስተኛ ክፍል"], // scoped to grade 5 only
    });

    const schedId = new ObjectId();
    const gDate = ethiopianDateStringToGregorian("2019-01-15")!;
    const schedDate = `${gDate.getUTCFullYear()}-${String(gDate.getUTCMonth() + 1).padStart(2, "0")}-${String(gDate.getUTCDate()).padStart(2, "0")}`;
    mockDbData.schedules.push({
      _id: schedId,
      date: schedDate,
      status: "scheduled",
    });

    const studentId = new ObjectId();
    mockDbData.students.push({
      _id: studentId,
      Unique_ID: "ST-777",
      First_Name: "አበበ",
      Father_Name: "ከበደ",
      Grade: "ሰባተኛ ክፍል", // outside scope
      status: "active",
    });

    const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        calendar: "ethiopian",
        date: "2019-01-15",
        scheduleSessionId: schedId.toString(),
        attendance: [{ studentId: studentId.toString(), present: true }],
      }),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.code).toBe("GRADE_SCOPE_RESTRICTED");
  });

  it("8. blocks attendance submission for quarantined students", async () => {
    (getToken as jest.Mock).mockResolvedValue({
      id: "u1",
      email: "admin@bhss.org",
      role: "Super Admin",
    });

    const schedId = new ObjectId();
    const gDate = ethiopianDateStringToGregorian("2019-01-15")!;
    const schedDate = `${gDate.getUTCFullYear()}-${String(gDate.getUTCMonth() + 1).padStart(2, "0")}-${String(gDate.getUTCDate()).padStart(2, "0")}`;
    mockDbData.schedules.push({
      _id: schedId,
      date: schedDate,
      status: "scheduled",
    });

    const studentId = new ObjectId();
    mockDbData.students.push({
      _id: studentId,
      Unique_ID: "ST-QUARANTINED",
      First_Name: "ተስፋዬ",
      Father_Name: "ኃይሌ",
      Grade: "አንደኛ ክፍል",
      status: "active",
      importStatus: "quarantined",
    });

    const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        calendar: "ethiopian",
        date: "2019-01-15",
        scheduleSessionId: schedId.toString(),
        attendance: [{ studentId: studentId.toString(), present: true }],
      }),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.code).toBe("STUDENT_QUARANTINED");
  });

  it("9. session-scoped upsert prevents cross-session overwrite on the same calendar date", async () => {
    (getToken as jest.Mock).mockResolvedValue({
      id: "u1",
      email: "admin@bhss.org",
      role: "Super Admin",
    });

    const studentId = new ObjectId();
    mockDbData.students.push({
      _id: studentId,
      Unique_ID: "ST-MULTI-SESSION",
      First_Name: "ዮናስ",
      Father_Name: "ዳዊት",
      Grade: "ሁለተኛ ክፍል",
      status: "active",
    });

    const sessionA = new ObjectId();
    const sessionB = new ObjectId();
    const date = "2019-01-15";

    const gDate = ethiopianDateStringToGregorian(date)!;
    const schedDate = `${gDate.getUTCFullYear()}-${String(gDate.getUTCMonth() + 1).padStart(2, "0")}-${String(gDate.getUTCDate()).padStart(2, "0")}`;
    mockDbData.class_sessions.push(
      { _id: sessionA, name: "Session A", isActive: true },
      { _id: sessionB, name: "Session B", isActive: true },
    );
    const schedA = new ObjectId();
    const schedB = new ObjectId();
    mockDbData.schedules.push(
      { _id: schedA, date: schedDate, classSessionId: sessionA, status: "scheduled" },
      { _id: schedB, date: schedDate, classSessionId: sessionB, status: "scheduled" },
    );

    // 1. Submit attendance for Session A
    const reqA = new NextRequest("http://localhost:3000/api/v1/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        calendar: "ethiopian",
        date,
        scheduleSessionId: schedA.toString(),
        classSessionId: sessionA.toString(),
        attendance: [{ studentId: studentId.toString(), present: true }],
      }),
    });
    const resA = await POST(reqA);
    expect(resA.status).toBe(200);

    // 2. Submit attendance for Session B on the exact same date
    const reqB = new NextRequest("http://localhost:3000/api/v1/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        calendar: "ethiopian",
        date,
        scheduleSessionId: schedB.toString(),
        classSessionId: sessionB.toString(),
        attendance: [{ studentId: studentId.toString(), present: false, reason: "Attended Choir instead" }],
      }),
    });
    const resB = await POST(reqB);
    expect(resB.status).toBe(200);

    // Verify both records exist and neither overwrote the other
    const attendanceRecords = mockDbData.attendance;
    expect(attendanceRecords.length).toBe(2);

    const recA = attendanceRecords.find((r) => r.classSessionId === sessionA.toString());
    const recB = attendanceRecords.find((r) => r.classSessionId === sessionB.toString());

    expect(recA).toBeDefined();
    expect(recA.present).toBe(true);

    expect(recB).toBeDefined();
    expect(recB.present).toBe(false);
    expect(recB.reason).toBe("Attended Choir instead");
  });

  it("10. idempotent re-submit for the same session and date updates rather than duplicates", async () => {
    (getToken as jest.Mock).mockResolvedValue({
      id: "u1",
      email: "admin@bhss.org",
      role: "Super Admin",
    });

    const studentId = new ObjectId();
    mockDbData.students.push({
      _id: studentId,
      Unique_ID: "ST-CORRECTION",
      First_Name: "ሣራ",
      Father_Name: "ግርማ",
      Grade: "አንደኛ ክፍል",
      status: "active",
    });

    const sessionA = new ObjectId();
    const date = "2019-01-15";

    const gDate = ethiopianDateStringToGregorian(date)!;
    const schedDate = `${gDate.getUTCFullYear()}-${String(gDate.getUTCMonth() + 1).padStart(2, "0")}-${String(gDate.getUTCDate()).padStart(2, "0")}`;
    mockDbData.class_sessions.push({ _id: sessionA, name: "Session A", isActive: true });
    const schedA = new ObjectId();
    mockDbData.schedules.push({ _id: schedA, date: schedDate, classSessionId: sessionA, status: "scheduled" });

    // 1. Initially marked absent
    const req1 = new NextRequest("http://localhost:3000/api/v1/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        calendar: "ethiopian",
        date,
        scheduleSessionId: schedA.toString(),
        classSessionId: sessionA.toString(),
        attendance: [{ studentId: studentId.toString(), present: false }],
      }),
    });
    await POST(req1);
    expect(mockDbData.attendance.length).toBe(1);
    expect(mockDbData.attendance[0].present).toBe(false);

    // 2. Corrected to present
    const req2 = new NextRequest("http://localhost:3000/api/v1/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        calendar: "ethiopian",
        date,
        scheduleSessionId: schedA.toString(),
        classSessionId: sessionA.toString(),
        attendance: [{ studentId: studentId.toString(), present: true }],
      }),
    });
    await POST(req2);

    // Still exactly 1 record, now marked present
    expect(mockDbData.attendance.length).toBe(1);
    expect(mockDbData.attendance[0].present).toBe(true);
  });
});
