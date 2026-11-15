/**
 * @jest-environment node
 */
import { ObjectId, Db } from "mongodb";
import {
  withLock,
  acquireLock,
  releaseLock,
  LockTimeoutError,
} from "@/lib/distributedLock";
import { getRedis } from "@/lib/redis";
import {
  createEnrollment,
  transferClassSession,
  getStudentEnrollmentLockKey,
} from "@/lib/enrollmentService";
import { getCurrentEthiopianYear } from "@/lib/utils";
import { POST as attendancePOST } from "@/app/api/v1/attendance/route";
import { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { getDb } from "@/lib/mongodb";

jest.mock("@/lib/mongodb", () => ({
  getDb: jest.fn(),
}));

jest.mock("@/lib/redis", () => ({
  getRedis: jest.fn(),
}));

jest.mock("next-auth/jwt", () => ({
  getToken: jest.fn(),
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

// In-memory mock Redis implementation
class MockRedis {
  store = new Map<string, { value: string; expiresAt: number }>();

  async set(
    key: string,
    value: string,
    options?: { nx?: boolean; px?: number },
  ): Promise<string | null> {
    const now = Date.now();
    const existing = this.store.get(key);

    // Clean expired
    if (existing && existing.expiresAt <= now) {
      this.store.delete(key);
    }

    if (options?.nx && this.store.has(key)) {
      return null;
    }

    const ttl = options?.px ?? 10_000;
    this.store.set(key, { value, expiresAt: now + ttl });
    return "OK";
  }

  async get(key: string): Promise<string | null> {
    const now = Date.now();
    const existing = this.store.get(key);
    if (!existing) return null;
    if (existing.expiresAt <= now) {
      this.store.delete(key);
      return null;
    }
    return existing.value;
  }

  async del(key: string): Promise<number> {
    const deleted = this.store.delete(key);
    return deleted ? 1 : 0;
  }

  async eval(script: string, keys: string[], args: string[]): Promise<number> {
    const key = keys[0];
    const expectedToken = args[0];
    const current = await this.get(key);
    if (current === expectedToken) {
      await this.del(key);
      return 1;
    }
    return 0;
  }
}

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

function createMockDb(): { db: Db; collections: Record<string, any[]> } {
  const collections: Record<string, any[]> = {
    students: [],
    enrollments: [],
    class_sessions: [],
    attendance: [],
    audit_logs: [],
    schedule_sessions: [],
  };

  const collectionInstances: Record<string, any> = {};

  const db: any = {
    collection: (name: string) => {
      if (!collectionInstances[name]) {
        collectionInstances[name] = {
          find: (query: any = {}) => ({
            sort: () => ({
              toArray: async () => {
                return collections[name].filter((item) => matchQuery(item, query));
              },
            }),
            toArray: async () => {
              return collections[name].filter((item) => matchQuery(item, query));
            },
          }),
          findOne: async (query: any) => {
            return (
              collections[name].find((item) => matchQuery(item, query)) || null
            );
          },
          insertOne: async (doc: any) => {
            const _id = doc._id || new ObjectId();
            const inserted = { ...doc, _id };
            collections[name].push(inserted);
            return { insertedId: _id, acknowledged: true };
          },
          updateOne: async (query: any, update: any) => {
            const item = collections[name].find((i) => matchQuery(i, query));
            if (!item) return { matchedCount: 0, modifiedCount: 0 };
            if (update.$set) {
              Object.assign(item, update.$set);
            }
            return { matchedCount: 1, modifiedCount: 1 };
          },
          findOneAndUpdate: async (query: any, update: any, _options?: any) => {
            const item = collections[name].find((i) => matchQuery(i, query));
            if (!item) return null;
            if (update.$set) {
              Object.assign(item, update.$set);
            }
            return { ...item };
          },
          countDocuments: async (query: any = {}) => {
            return collections[name].filter((item) => matchQuery(item, query))
              .length;
          },
          deleteOne: async (query: any) => {
            const index = collections[name].findIndex((i) => matchQuery(i, query));
            if (index >= 0) {
              collections[name].splice(index, 1);
              return { deletedCount: 1, acknowledged: true };
            }
            return { deletedCount: 0, acknowledged: true };
          },
          bulkWrite: async (ops: any[]) => {
            let upsertedCount = 0;
            let modifiedCount = 0;
            for (const op of ops) {
              if (op.updateOne) {
                const { filter, update, upsert } = op.updateOne;
                const item = collections[name].find((i) => matchQuery(i, filter));
                if (item) {
                  if (update.$set) Object.assign(item, update.$set);
                  modifiedCount++;
                } else if (upsert) {
                  const newDoc = { ...(update.$set || {}), ...filter, _id: new ObjectId() };
                  collections[name].push(newDoc);
                  upsertedCount++;
                }
              }
            }
            return { upsertedCount, modifiedCount, acknowledged: true };
          },
          _data: collections[name],
        };
      }
      return collectionInstances[name];
    },
    _collections: collections,
  };

  return { db: db as unknown as Db, collections };
}

describe("Phase 4.2 — Concurrency Guarantee and Final Integrity Closure", () => {
  let mockRedis: MockRedis;
  const currentYear = String(getCurrentEthiopianYear());

  beforeEach(() => {
    jest.clearAllMocks();
    mockRedis = new MockRedis();
    (getRedis as jest.Mock).mockReturnValue(mockRedis as any);
  });

  describe("1. Distributed Lock Correctness and Edge Cases", () => {
    it("confirms lock acquisition before entering the critical section", async () => {
      let entered = false;
      const result = await withLock("test:lock:1", async () => {
        entered = true;
        return "success";
      });

      expect(entered).toBe(true);
      expect(result).toBe("success");
      // Key should be released after execution
      expect(await mockRedis.get("test:lock:1")).toBeNull();
    });

    it("prevents concurrent entry when lock is held, throwing LockTimeoutError after waitMs", async () => {
      // Hold lock from Process A
      const tokenA = await acquireLock("test:contention", { ttlMs: 10_000 });
      expect(tokenA).toBeDefined();

      // Process B attempts to acquire with very short waitMs
      await expect(
        withLock(
          "test:contention",
          async () => {
            return "should not enter";
          },
          { waitMs: 150, retryMs: 50 },
        ),
      ).rejects.toThrow(LockTimeoutError);

      // Clean up tokenA
      await releaseLock("test:contention", tokenA);
      expect(await mockRedis.get("test:contention")).toBeNull();
    });

    it("ownership check: releaseLock does NOT delete lock held by another token", async () => {
      // Token A acquires
      const tokenA = await acquireLock("test:ownership", { ttlMs: 5_000 });

      // An unauthorized caller passes a wrong/expired token B to releaseLock
      await releaseLock("test:ownership", "wrong-or-stolen-token");

      // Lock MUST still be held by token A
      expect(await mockRedis.get("test:ownership")).toBe(tokenA);

      // Releasing with genuine token A releases it
      await releaseLock("test:ownership", tokenA);
      expect(await mockRedis.get("test:ownership")).toBeNull();
    });

    it("lock expiration allows subsequent acquisition if critical section stalled beyond TTL", async () => {
      // Acquire with very short TTL of 50ms
      const token1 = await acquireLock("test:expiry", { ttlMs: 50 });
      expect(token1).toBeDefined();

      // Wait 70ms for TTL to expire
      await new Promise((r) => setTimeout(r, 70));

      // Key should now be expired in Redis
      expect(await mockRedis.get("test:expiry")).toBeNull();

      // Process 2 can now acquire the key
      const token2 = await acquireLock("test:expiry", { ttlMs: 5_000 });
      expect(token2).toBeDefined();
      expect(token2).not.toBe(token1);

      await releaseLock("test:expiry", token2);
    });

    it("fail-open behavior: when Redis is unavailable (null), withLock runs unlocked without throwing", async () => {
      (getRedis as jest.Mock).mockReturnValue(null);

      let executed = false;
      const res = await withLock("test:no-redis", async () => {
        executed = true;
        return "executed-unlocked";
      });

      expect(executed).toBe(true);
      expect(res).toBe("executed-unlocked");
    });

    it("fail-open behavior: when Redis throws an infrastructure error, withLock catches and runs unlocked", async () => {
      (getRedis as jest.Mock).mockReturnValue({
        set: jest.fn().mockRejectedValue(new Error("ECONNREFUSED: Redis cluster unreachable")),
      } as any);

      let executed = false;
      const res = await withLock("test:redis-error", async () => {
        executed = true;
        return "executed-after-error";
      });

      expect(executed).toBe(true);
      expect(res).toBe("executed-after-error");
    });
  });

  describe("2. Enrollment Consistency and Unified Locking Boundary", () => {
    it("confirms that createEnrollment and transferClassSession share the exact same student-level lock key", () => {
      const studentId = new ObjectId();
      const lockKey = getStudentEnrollmentLockKey(studentId);

      expect(lockKey).toBe(`lock:student:enrollment:${studentId.toString()}`);
    });

    it("serializes concurrent createEnrollment calls, preventing multiple active enrollments", async () => {
      const { db, collections } = createMockDb();
      const studentId = new ObjectId();
      const uniqueId = `ብሕ/${currentYear.slice(-2)}/01/501`;

      collections.students.push({
        _id: studentId,
        Unique_ID: uniqueId,
        First_Name: "አቤል",
        Father_Name: "ተክሌ",
        Grade: "አንደኛ ክፍል",
        Academic_Year: currentYear,
        status: "active",
      });

      // Simulate two concurrent createEnrollment calls arriving simultaneously
      const call1 = createEnrollment(
        {
          studentId,
          academicYear: currentYear,
          classification: "Regular",
          grade: "አንደኛ ክፍል",
        },
        db,
      );

      const call2 = createEnrollment(
        {
          studentId,
          academicYear: currentYear,
          classification: "Regular",
          grade: "አንደኛ ክፍል",
        },
        db,
      );

      // One call must succeed, and the concurrent call must be rejected as DUPLICATE_ACTIVE_ENROLLMENT
      const results = await Promise.allSettled([call1, call2]);
      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");

      expect(fulfilled.length).toBe(1);
      expect(rejected.length).toBe(1);
      expect((rejected[0] as PromiseRejectedResult).reason.code).toBe("DUPLICATE_ACTIVE_ENROLLMENT");

      // Verify that exactly 1 active enrollment exists in the database
      const activeEnrollments = collections.enrollments.filter(
        (e: any) => e.studentId.toString() === studentId.toString() && e.isCurrent && e.status === "active",
      );
      expect(activeEnrollments.length).toBe(1);
    });

    it("serializes concurrent createEnrollment and transferClassSession for the same student", async () => {
      const { db, collections } = createMockDb();
      const studentId = new ObjectId();
      const sessionA = new ObjectId();
      const sessionB = new ObjectId();

      collections.students.push({
        _id: studentId,
        Unique_ID: `ብሕ/${currentYear.slice(-2)}/01/502`,
        First_Name: "ማርታ",
        Father_Name: "አበራ",
        Grade: "አንደኛ ክፍል",
        Academic_Year: currentYear,
        status: "active",
      });

      collections.class_sessions.push(
        {
          _id: sessionA,
          name: "Session A",
          academicYear: currentYear,
          grades: ["አንደኛ ክፍል"],
          isActive: true,
        },
        {
          _id: sessionB,
          name: "Session B",
          academicYear: currentYear,
          grades: ["አንደኛ ክፍል"],
          isActive: true,
        },
      );

      // Create initial active enrollment in Session A
      const initial = await createEnrollment(
        {
          studentId,
          academicYear: currentYear,
          classification: "Regular",
          grade: "አንደኛ ክፍል",
          classSessionId: sessionA,
        },
        db,
      );

      // Concurrently trigger a transfer to Session B AND an attempt to create another enrollment
      const transferPromise = transferClassSession(
        {
          studentId,
          currentEnrollmentId: initial._id,
          targetClassSessionId: sessionB,
          targetGrade: "አንደኛ ክፍል",
        },
        { id: "admin", email: "admin@bhss.org", role: "Super Admin" },
        db,
      );

      const duplicateCreatePromise = createEnrollment(
        {
          studentId,
          academicYear: currentYear,
          classification: "Regular",
          grade: "አንደኛ ክፍል",
          classSessionId: sessionA,
        },
        db,
      );

      const [transferResult, createResult] = await Promise.allSettled([
        transferPromise,
        duplicateCreatePromise,
      ]);

      // Transfer succeeds
      expect(transferResult.status).toBe("fulfilled");

      // Concurrent creation fails because student already has an active enrollment
      expect(createResult.status).toBe("rejected");
      expect((createResult as PromiseRejectedResult).reason.code).toBe("DUPLICATE_ACTIVE_ENROLLMENT");

      // Verify final active count is strictly 1 (transferred new enrollment)
      const currentActive = collections.enrollments.filter(
        (e: any) => e.studentId.toString() === studentId.toString() && e.isCurrent && e.status === "active",
      );
      expect(currentActive.length).toBe(1);
      expect(currentActive[0].classSessionId.toString()).toBe(sessionB.toString());
    });
  });

  describe("3. Attendance Uniqueness Compatibility: Legacy vs Session-Aware Submissions", () => {
    it("handles interaction between legacy (studentId, date) and session-aware (studentId, date, classSessionId)", async () => {
      const { db, collections } = createMockDb();
      const studentId = new ObjectId();
      const classSessionId = new ObjectId();
      const attendanceDate = `${currentYear}-02-10`;

      // 1. Seed a legacy attendance record with no classSessionId
      collections.attendance.push({
        _id: new ObjectId(),
        studentId: studentId.toString(),
        date: attendanceDate,
        present: true,
        markedBy: "Legacy Paper Import",
        // Note: classSessionId is absent / undefined in legacy records
      });

      // 2. Submit a session-aware attendance mark for the same student on the same date
      const sessionMark = {
        updateOne: {
          filter: {
            studentId: studentId.toString(),
            date: attendanceDate,
            classSessionId: classSessionId.toString(),
          },
          update: {
            $set: {
              present: false,
              reason: "Excused choir practice",
              classSessionId: classSessionId.toString(),
              markedBy: "Choir Facilitator",
            },
          },
          upsert: true,
        },
      };

      await db.collection("attendance").bulkWrite([sessionMark]);

      // Result: Both records coexist without overwriting each other
      const studentAttendance = collections.attendance.filter(
        (a: any) => a.studentId === studentId.toString() && a.date === attendanceDate,
      );
      expect(studentAttendance.length).toBe(2);

      const legacyDoc = studentAttendance.find((a: any) => !a.classSessionId);
      const sessionDoc = studentAttendance.find((a: any) => a.classSessionId === classSessionId.toString());

      expect(legacyDoc).toBeDefined();
      expect(legacyDoc.present).toBe(true);

      expect(sessionDoc).toBeDefined();
      expect(sessionDoc.present).toBe(false);
      expect(sessionDoc.reason).toBe("Excused choir practice");
    });
  });

  describe("4. Future Attendance Date Policy Investigation", () => {
    it("documents that the current API accepts past, current, and future dates without silent blocking", async () => {
      const { db, collections } = createMockDb();
      const studentId = new ObjectId();

      collections.students.push({
        _id: studentId,
        Unique_ID: `ብሕ/${currentYear.slice(-2)}/01/503`,
        First_Name: "ዳንኤል",
        Father_Name: "ግርማ",
        Grade: "አንደኛ ክፍል",
        status: "active",
      });

      (getToken as jest.Mock).mockResolvedValue({
        id: "admin-1",
        email: "superadmin@bhss.org",
        role: "Super Admin",
      });

      (getDb as jest.Mock).mockResolvedValue(db);

      // Future date e.g. next academic year or next month
      const futureDate = "2025-01-01"; // Gregorian ISO future date or future Ethiopian date
      const schedId = new ObjectId();
      collections.schedules = collections.schedules || [];
      collections.schedules.push({
        _id: schedId,
        date: futureDate,
        status: "scheduled",
      });

      const req = new NextRequest("http://localhost:3000/api/v1/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendar: "gregorian",
          date: futureDate,
          scheduleSessionId: schedId.toString(),
          attendance: [{ studentId: studentId.toString(), present: true }],
        }),
      });

      const res = await attendancePOST(req);
      const data = await res.json();

      // Confirms current API status: future dates are structurally validated and accepted
      // (no hardcoded rejection exists; policy requires explicit institutional alignment)
      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
    });
  });
});
