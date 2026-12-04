import { ObjectId, Db } from "mongodb";
import {
  createEnrollment,
  transferClassSession,
  getEnrollmentsByStudent,
  getActiveEnrollmentForCurrentYear,
  isAmbiguousGradeStream,
  EnrollmentServiceError,
} from "@/lib/enrollmentService";
import {
  isAttendanceAllowedForStudent,
  updateStudentLifecycleStatus,
  updateStudentImportStatus,
} from "@/lib/studentLifecycleService";
import {
  resolveAttendanceRoster,
  buildAttendanceRecordFields,
  detectCalendarType,
} from "@/lib/attendanceService";
import {
  createSignedQrText,
  verifySignedQrText,
  repairStudentQr,
  decodeQrImageBuffer,
} from "@/lib/qr";
import { getCurrentEthiopianYear } from "@/lib/utils";
import { Student, Enrollment, ClassSession } from "@/lib/models";

// In-memory mock MongoDB collections
function createMockDb(): Db {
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

  return db as unknown as Db;
}

function matchQuery(item: any, query: any): boolean {
  for (const key of Object.keys(query)) {
    const val = query[key];
    if (key === "$or" && Array.isArray(val)) {
      const orMatched = val.some((subQuery) => matchQuery(item, subQuery));
      if (!orMatched) return false;
      continue;
    }

    if (val && typeof val === "object" && !Array.isArray(val) && !(val instanceof ObjectId) && !(val instanceof Date)) {
      if ("$in" in val) {
        const targetVal = item[key];
        const stringifiedVal = targetVal instanceof ObjectId ? targetVal.toString() : targetVal;
        const inMatch = val.$in.some((candidate: any) => {
          const stringifiedCandidate = candidate instanceof ObjectId ? candidate.toString() : candidate;
          return (
            targetVal === candidate ||
            stringifiedVal === stringifiedCandidate ||
            (candidate instanceof ObjectId && targetVal?.equals?.(candidate))
          );
        });
        if (!inMatch) return false;
        continue;
      }
      if ("$ne" in val) {
        if (item[key] === val.$ne) return false;
        continue;
      }
    }

    const itemVal = item[key];
    if (itemVal instanceof ObjectId && typeof val === "string") {
      if (itemVal.toString() !== val) return false;
    } else if (typeof itemVal === "string" && val instanceof ObjectId) {
      if (itemVal !== val.toString()) return false;
    } else if (itemVal instanceof ObjectId && val instanceof ObjectId) {
      if (!itemVal.equals(val)) return false;
    } else if (itemVal !== val) {
      return false;
    }
  }
  return true;
}

describe("Phase 4: Enrollment Integrity and Attendance", () => {
  const currentYearNum = getCurrentEthiopianYear();
  const currentYear = String(currentYearNum);
  const pastYear = String(currentYearNum - 1);

  let mockDb: Db;

  beforeEach(() => {
    mockDb = createMockDb();
  });

  describe("1. Student Identity and Multi-Academic-Year Enrollment Support", () => {
    it("preserves exact Unique_ID and allows multiple historical enrollments across different years", async () => {
      const studentId = new ObjectId();
      const exactUniqueId = `ብሕ/${currentYear.slice(-2)}/01/042`;

      await mockDb.collection("students").insertOne({
        _id: studentId,
        Unique_ID: exactUniqueId,
        First_Name: "አቤል",
        Father_Name: "ተክሌ",
        Grade: "አንደኛ ክፍል",
        Classification: "Regular",
        Academic_Year: currentYear,
        status: "active",
      });

      // Historical past year enrollment
      await mockDb.collection("enrollments").insertOne({
        studentId,
        academicYear: pastYear,
        classification: "Regular",
        grade: "መጀመሪያ ዓመት",
        uniqueId: exactUniqueId,
        status: "completed",
        isCurrent: false,
        createdAt: new Date("2024-09-01"),
      });

      // Active current year enrollment
      const activeEnrollment = await createEnrollment(
        {
          studentId,
          academicYear: currentYear,
          classification: "Regular",
          grade: "አንደኛ ክፍል",
        },
        mockDb,
      );

      expect(activeEnrollment.status).toBe("active");
      expect(activeEnrollment.academicYear).toBe(currentYear);

      // Verify all student enrollments can be retrieved (handling both ObjectId and string)
      const allEnrollments = await getEnrollmentsByStudent(studentId, mockDb);
      expect(allEnrollments.length).toBe(2);

      const student = await mockDb.collection("students").findOne({ _id: studentId });
      // Exact Unique_ID is never changed
      expect(student?.Unique_ID).toBe(exactUniqueId);
    });

    it("prevents duplicate active enrollments for the same student, academic year, and classification", async () => {
      const studentId = new ObjectId();
      await mockDb.collection("students").insertOne({
        _id: studentId,
        Unique_ID: `ብሕ/${currentYear.slice(-2)}/02/011`,
        First_Name: "ሳራ",
        Father_Name: "ዮሐንስ",
        Grade: "ሁለተኛ ክፍል",
        Classification: "Regular",
        Academic_Year: currentYear,
        status: "active",
      });

      // First active enrollment
      await createEnrollment(
        {
          studentId,
          academicYear: currentYear,
          classification: "Regular",
          grade: "ሁለተኛ ክፍል",
        },
        mockDb,
      );

      // Attempt second active enrollment in same year & classification
      await expect(
        createEnrollment(
          {
            studentId,
            academicYear: currentYear,
            classification: "Regular",
            grade: "ሁለተኛ ክፍል",
          },
          mockDb,
        ),
      ).rejects.toThrow(EnrollmentServiceError);
    });
  });

  describe("2. Class Transfer and History Preservation", () => {
    it("preserves previous enrollment as transferred, creates new active enrollment, and updates student", async () => {
      const studentId = new ObjectId();
      const sessionAId = new ObjectId();
      const sessionBId = new ObjectId();

      await mockDb.collection("class_sessions").insertOne({
        _id: sessionAId,
        name: "Morning Shift Grade 3",
        grades: ["ሦስተኛ ክፍል"],
        academicYear: currentYear,
        isActive: true,
      });

      await mockDb.collection("class_sessions").insertOne({
        _id: sessionBId,
        name: "Afternoon Shift Grade 3",
        grades: ["ሦስተኛ ክፍል"],
        academicYear: currentYear,
        isActive: true,
      });

      await mockDb.collection("students").insertOne({
        _id: studentId,
        Unique_ID: `ብሕ/${currentYear.slice(-2)}/03/005`,
        First_Name: "ዳዊት",
        Father_Name: "ኃይሉ",
        Grade: "ሦስተኛ ክፍል",
        classSessionId: sessionAId,
        Academic_Year: currentYear,
        status: "active",
      });

      const initialEnrollment = await createEnrollment(
        {
          studentId,
          academicYear: currentYear,
          classification: "Regular",
          grade: "ሦስተኛ ክፍል",
          classSessionId: sessionAId,
        },
        mockDb,
      );

      const transferResult = await transferClassSession(
        {
          studentId,
          targetClassSessionId: sessionBId,
          reason: "Schedule shift requested by parents",
        },
        { id: "admin-1", email: "admin@bhss.org", role: "Super Admin" },
        mockDb,
      );

      expect(transferResult.previousEnrollment.status).toBe("transferred");
      expect(transferResult.previousEnrollment.isCurrent).toBe(false);
      expect(transferResult.previousEnrollment.endDate).toBeDefined();

      expect(transferResult.newEnrollment.status).toBe("active");
      expect(transferResult.newEnrollment.isCurrent).toBe(true);
      expect(transferResult.newEnrollment.classSessionId).toEqual(sessionBId);
      expect(transferResult.newEnrollment.previousEnrollmentId).toEqual(
        initialEnrollment._id,
      );

      // Check student updated
      const student = await mockDb.collection("students").findOne({ _id: studentId });
      expect(student?.classSessionId).toEqual(sessionBId);

      // Verify audit trail logged
      const audits = (mockDb as any)._collections.audit_logs;
      expect(audits.length).toBeGreaterThan(0);
      expect(audits[audits.length - 1].summary).toContain("Transferred student");
    });
  });

  describe("3. Ambiguous Historical Grade Handling", () => {
    it("flags ambiguous grades without stream suffix instead of silently inventing shifts", async () => {
      expect(isAmbiguousGradeStream("ሰባተኛ ክፍል")).toBe(true);
      expect(isAmbiguousGradeStream("Grade 7")).toBe(true);
      expect(isAmbiguousGradeStream("ስምንተኛ ክፍል")).toBe(true);

      // Unambiguous stream-suffixed grades
      expect(isAmbiguousGradeStream("ሰባተኛ ክፍል ጥዋት")).toBe(false);
      expect(isAmbiguousGradeStream("ሰባተኛ ክፍል ከሰዓት")).toBe(false);
      expect(isAmbiguousGradeStream("ሦስተኛ ክፍል")).toBe(false);

      const studentId = new ObjectId();
      await mockDb.collection("students").insertOne({
        _id: studentId,
        Unique_ID: `ብሕ/${currentYear.slice(-2)}/07/001`,
        First_Name: "ዮናስ",
        Father_Name: "ግርማ",
        Grade: "ሰባተኛ ክፍል",
        Classification: "Regular",
        Academic_Year: currentYear,
        status: "active",
      });

      const enr = await createEnrollment(
        {
          studentId,
          academicYear: currentYear,
          classification: "Regular",
          grade: "ሰባተኛ ክፍል",
        },
        mockDb,
      );

      expect(enr.ambiguousGrade).toBe(true);
      expect(enr.requiresStreamResolution).toBe(true);
    });
  });

  describe("4. Student Lifecycle vs Import Quarantine Separation", () => {
    it("quarantining an import updates importStatus without modifying educational lifecycle status", async () => {
      const studentId = new ObjectId();
      await mockDb.collection("students").insertOne({
        _id: studentId,
        Unique_ID: `ብሕ/${currentYear.slice(-2)}/01/099`,
        First_Name: "ማርታ",
        Father_Name: "ዘውዴ",
        Grade: "አንደኛ ክፍል",
        Classification: "Regular",
        Academic_Year: currentYear,
        status: "active", // Educational status
      });

      const updated = await updateStudentImportStatus({
        studentId,
        importStatus: "quarantined",
        quarantineReason: "Duplicate national ID conflict detected during Excel import",
        user: { id: "u-1", email: "importer@bhss.org", role: "Super Admin" },
        db: mockDb,
      });

      // Educational lifecycle status is PRESERVED as active
      expect(updated.status).toBe("active");
      expect(updated.importStatus).toBe("quarantined");
      expect(updated.importQuarantineReason).toContain("Duplicate national ID conflict");

      // Verify audit log
      const audits = (mockDb as any)._collections.audit_logs;
      const lastAudit = audits[audits.length - 1];
      expect(lastAudit.newImportStatus).toBe("quarantined");
    });

    it("evaluates attendance eligibility based on effective-date rules and blocks quarantined records", () => {
      // 1. Quarantined student is blocked regardless of date
      const quarantinedStudent: Partial<Student> = {
        status: "active",
        importStatus: "quarantined",
      };
      expect(isAttendanceAllowedForStudent(quarantinedStudent, `${currentYear}-05-15`)).toBe(false);

      // 2. Pending review import is blocked
      const pendingReviewStudent: Partial<Student> = {
        status: "active",
        importStatus: "pending_review",
      };
      expect(isAttendanceAllowedForStudent(pendingReviewStudent, `${currentYear}-05-15`)).toBe(false);

      // 3. Normal active student without importStatus (legacy) is allowed
      const legacyStudent: Partial<Student> = {
        status: "active",
      };
      expect(isAttendanceAllowedForStudent(legacyStudent, `${currentYear}-05-15`)).toBe(true);

      // 4. Withdrawn student with effective date:
      // Allowed on or before effective date, blocked after effective date
      const withdrawnStudent: Partial<Student> = {
        status: "withdrawn",
        statusEffectiveDate: `${currentYear}-03-10`,
      };
      // On effective date: allowed
      expect(isAttendanceAllowedForStudent(withdrawnStudent, `${currentYear}-03-10`)).toBe(true);
      // Before effective date: allowed
      expect(isAttendanceAllowedForStudent(withdrawnStudent, `${currentYear}-02-10`)).toBe(true);
      // After effective date: blocked
      expect(isAttendanceAllowedForStudent(withdrawnStudent, `${currentYear}-03-15`)).toBe(false);
    });
  });

  describe("5. Attendance Roster Dual-Source Resolution and Legacy Fallback", () => {
    it("returns active enrollments as primary source and controlled legacy fallback for students without enrollments", async () => {
      const student1Id = new ObjectId();
      const student2Id = new ObjectId();
      const quarantinedId = new ObjectId();
      const withdrawnId = new ObjectId();

      const uId1 = `ብሕ/${currentYear.slice(-2)}/01/001`;
      const uId2 = `ብሕ/${currentYear.slice(-2)}/01/002`;
      const uId3 = `ብሕ/${currentYear.slice(-2)}/01/003`;
      const uId4 = `ብሕ/${currentYear.slice(-2)}/01/004`;

      // Student 1: has active enrollment
      await mockDb.collection("students").insertOne({
        _id: student1Id,
        Unique_ID: uId1,
        First_Name: "ተስፋዬ",
        Father_Name: "አበራ",
        Grade: "አንደኛ ክፍል",
        Classification: "Regular",
        Academic_Year: currentYear,
        status: "active",
      });
      await mockDb.collection("enrollments").insertOne({
        studentId: student1Id,
        academicYear: currentYear,
        classification: "Regular",
        grade: "አንደኛ ክፍል",
        uniqueId: uId1,
        status: "active",
        isCurrent: true,
      });

      // Student 2: legacy student with NO enrollment record
      await mockDb.collection("students").insertOne({
        _id: student2Id,
        Unique_ID: uId2,
        First_Name: "ኤልያስ",
        Father_Name: "በቀለ",
        Grade: "አንደኛ ክፍል",
        Classification: "Regular",
        Academic_Year: currentYear,
        status: "active",
      });

      // Quarantined student: has enrollment, but import quarantined
      await mockDb.collection("students").insertOne({
        _id: quarantinedId,
        Unique_ID: uId3,
        First_Name: "ሰለሞን",
        Father_Name: "ካሳ",
        Grade: "አንደኛ ክፍል",
        Classification: "Regular",
        Academic_Year: currentYear,
        status: "active",
        importStatus: "quarantined",
      });
      await mockDb.collection("enrollments").insertOne({
        studentId: quarantinedId,
        academicYear: currentYear,
        classification: "Regular",
        grade: "አንደኛ ክፍል",
        uniqueId: uId3,
        status: "active",
        isCurrent: true,
      });

      // Withdrawn student: has enrollment, withdrawn on currentYear-02-01
      await mockDb.collection("students").insertOne({
        _id: withdrawnId,
        Unique_ID: uId4,
        First_Name: "ሩት",
        Father_Name: "ዓለሙ",
        Grade: "አንደኛ ክፍል",
        Classification: "Regular",
        Academic_Year: currentYear,
        status: "withdrawn",
        statusEffectiveDate: `${currentYear}-02-01`,
      });
      await mockDb.collection("enrollments").insertOne({
        studentId: withdrawnId,
        academicYear: currentYear,
        classification: "Regular",
        grade: "አንደኛ ክፍል",
        uniqueId: uId4,
        status: "active",
        isCurrent: true,
      });

      const rosterDate = `${currentYear}-05-10`; // After withdrawn effective date
      const initialStudentCount = await mockDb.collection("students").countDocuments();
      const initialEnrollmentCount = await mockDb.collection("enrollments").countDocuments();

      const result = await resolveAttendanceRoster(
        {
          academicYear: currentYear,
          date: rosterDate,
          grade: "አንደኛ ክፍል",
        },
        mockDb,
      );

      // Quarantined student MUST NOT appear in the roster
      expect(result.students.some((s) => s.uniqueId === uId3)).toBe(false);

      // Student 1 resolved via enrollment
      const s1 = result.students.find((s) => s.uniqueId === uId1);
      expect(s1).toBeDefined();
      expect(s1?.rosterSource).toBe("enrollment");
      expect(s1?.isEligible).toBe(true);

      // Student 2 resolved via legacy student fallback
      const s2 = result.students.find((s) => s.uniqueId === uId2);
      expect(s2).toBeDefined();
      expect(s2?.rosterSource).toBe("legacy_student");
      expect(s2?.isEligible).toBe(true);

      // Withdrawn student is in roster but marked ineligible for date after withdrawal
      const sw = result.students.find((s) => s.uniqueId === uId4);
      expect(sw).toBeDefined();
      expect(sw?.isEligible).toBe(false);

      expect(result.enrollmentSourceCount).toBe(2); // s1 + sw
      expect(result.legacySourceCount).toBe(1); // s2

      // Strictly read-only guarantee: zero documents added or changed
      const finalStudentCount = await mockDb.collection("students").countDocuments();
      const finalEnrollmentCount = await mockDb.collection("enrollments").countDocuments();
      expect(finalStudentCount).toBe(initialStudentCount);
      expect(finalEnrollmentCount).toBe(initialEnrollmentCount);
    });
  });

  describe("6. Attendance Date and Calendar Compatibility", () => {
    it("builds attendance records with Ethiopian date, calendar type, canonical Gregorian UTC date, and timestamp", () => {
      const record = buildAttendanceRecordFields({
        studentId: "student-123",
        date: `${currentYear}-05-15`,
        present: true,
        hasPermission: false,
        grade: "አንደኛ ክፍል",
        markedBy: "teacher@bhss.org",
      });

      expect(record.date).toBe(`${currentYear}-05-15`);
      expect(record.calendar).toBe("ethiopian");
      expect(record.isoUtcDate).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(record.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(record.present).toBe(true);
      expect(record.Grade).toBe("አንደኛ ክፍል");
    });
  });

  describe("7. QR Verification and Safe Administrative Repair", () => {
    it("generates signed QR text with HMAC-SHA256 of exact Unique_ID and verifies successfully", () => {
      const uniqueId = `ብሕ/${currentYear.slice(-2)}/01/077`;
      const signedText = createSignedQrText(uniqueId);
      expect(signedText).toContain("BHSSQR|v1|");

      const verification = verifySignedQrText(signedText);
      expect(verification.ok).toBe(true);
      if (verification.ok) {
        expect(verification.uniqueId).toBe(uniqueId);
      }
    });

    it("repairStudentQr validates Unique_ID, generates verified image, updates student, and logs audit trail", async () => {
      const studentId = new ObjectId();
      const exactUniqueId = `ብሕ/${currentYear.slice(-2)}/04/088`;

      await mockDb.collection("students").insertOne({
        _id: studentId,
        Unique_ID: exactUniqueId,
        First_Name: "ሄኖክ",
        Father_Name: "ተፈራ",
        Grade: "አራተኛ ክፍል",
        Academic_Year: currentYear,
        status: "active",
      });

      const repairResult = await repairStudentQr(
        studentId,
        { id: "admin-42", email: "superadmin@bhss.org", role: "Super Admin" },
        mockDb,
      );

      expect(repairResult.ok).toBe(true);
      expect(repairResult.verifiedUniqueId).toBe(exactUniqueId);
      expect(repairResult.qrDataUrl).toMatch(/^data:image\/png;base64,/);

      // Verify student in database was updated with qr_code
      const student = await mockDb.collection("students").findOne({ _id: studentId });
      expect(student?.qr_code).toBe(repairResult.qrDataUrl);

      // Verify audit log was recorded
      const audits = (mockDb as any)._collections.audit_logs;
      const qrAudit = audits.find(
        (a: any) =>
          a.documentId === studentId.toString() &&
          a.summary?.includes("Administrative QR repair"),
      );
      expect(qrAudit).toBeDefined();
      expect(qrAudit?.userEmail).toBe("superadmin@bhss.org");
    });

    it("decodeQrImageBuffer decodes actual PNG buffer and rejects corrupted buffer", async () => {
      const QRCode = await import("qrcode");
      const signedPayload = createSignedQrText("ብሕ/19/01/999");
      const pngBuffer = await QRCode.toBuffer(signedPayload, {
        errorCorrectionLevel: "H",
        width: 256,
      });

      const decoded = decodeQrImageBuffer(pngBuffer);
      expect(decoded).toBe(signedPayload);

      // Invalid / corrupted buffer throws clear error
      const corruptedBuffer = Buffer.from("this is not a valid png image buffer");
      expect(() => decodeQrImageBuffer(corruptedBuffer)).toThrow(/Invalid image format/);
    });

    it("repairStudentQr performs compensating rollback when audit logging throws", async () => {
      const studentId = new ObjectId();
      const exactUniqueId = `ብሕ/${currentYear.slice(-2)}/05/111`;
      const originalQrCode = "data:image/png;base64,ORIGINAL_QR_CODE";

      await mockDb.collection("students").insertOne({
        _id: studentId,
        Unique_ID: exactUniqueId,
        First_Name: "ዳዊት",
        Father_Name: "አበበ",
        Grade: "አምስተኛ ክፍል",
        Academic_Year: currentYear,
        status: "active",
        qr_code: originalQrCode,
      });

      // Simulate audit log insertion failure in database
      const originalInsertOne = mockDb.collection("audit_logs").insertOne;
      mockDb.collection("audit_logs").insertOne = async () => {
        throw new Error("Audit DB connection failed");
      };

      await expect(
        repairStudentQr(
          studentId,
          { id: "admin-fail", email: "admin@bhss.org", role: "Super Admin" },
          mockDb,
        ),
      ).rejects.toThrow(/QR repair rolled back: Audit logging failed/);

      // Verify compensating rollback restored the original qr_code
      const revertedStudent = await mockDb.collection("students").findOne({ _id: studentId });
      expect(revertedStudent?.qr_code).toBe(originalQrCode);

      mockDb.collection("audit_logs").insertOne = originalInsertOne;
    });
  });

  describe("8. Enrollment Concurrency and Transfer Rollback Hardening", () => {
    it("transferClassSession performs compensating rollback when student placement update fails", async () => {
      const studentId = new ObjectId();
      const targetSessionId = new ObjectId();

      const originalStudent = {
        _id: studentId,
        Unique_ID: `ብሕ/${currentYear.slice(-2)}/01/222`,
        First_Name: "ሳራ",
        Father_Name: "ኃይሉ",
        Grade: "አንደኛ ክፍል",
        Academic_Year: currentYear,
        status: "active",
        classSessionId: undefined,
        classSessionName: undefined,
      };
      await mockDb.collection("students").insertOne(originalStudent);

      await mockDb.collection("class_sessions").insertOne({
        _id: targetSessionId,
        name: "Morning Class Session",
        academicYear: currentYear,
        grades: ["አንደኛ ክፍል"],
        dayOfWeek: "እሁድ",
        isActive: true,
      });

      const initialEnrollment = await createEnrollment(
        {
          studentId,
          academicYear: currentYear,
          classification: "Regular",
          grade: "አንደኛ ክፍል",
        },
        mockDb,
      );

      // Force student update to fail during transfer by making students.updateOne throw when setting classSessionId
      const originalUpdateOne = mockDb.collection("students").updateOne;
      mockDb.collection("students").updateOne = async (query: any, update: any) => {
        if (update?.$set && "classSessionId" in update.$set) {
          throw new Error("Simulated database failure during student placement update");
        }
        return originalUpdateOne(query, update);
      };

      await expect(
        transferClassSession(
          {
            studentId,
            currentEnrollmentId: initialEnrollment._id,
            targetClassSessionId: targetSessionId,
            targetGrade: "አንደኛ ክፍል",
          },
          { id: "admin", email: "admin@bhss.org", role: "Super Admin" },
          mockDb,
        ),
      ).rejects.toThrow("Simulated database failure during student placement update");

      // Verify compensating rollback: original enrollment remains active and isCurrent
      const restoredEnrollment = await mockDb.collection("enrollments").findOne({ _id: initialEnrollment._id });
      expect(restoredEnrollment?.status).toBe("active");
      expect(restoredEnrollment?.isCurrent).toBe(true);

      // Restore mockDb
      mockDb.collection("students").updateOne = originalUpdateOne;
    });
  });

  describe("9. Roster Conflict Detection and Calendar Hardening", () => {
    it("resolveAttendanceRoster detects conflicting multiple active enrollments for the same student", async () => {
      const studentId = new ObjectId();
      const uniqueId = `ብሕ/${currentYear.slice(-2)}/02/333`;

      await mockDb.collection("students").insertOne({
        _id: studentId,
        Unique_ID: uniqueId,
        First_Name: "ዮናስ",
        Father_Name: "ግርማ",
        Grade: "ሁለተኛ ክፍል",
        Academic_Year: currentYear,
        status: "active",
      });

      // Insert two active enrollments for the same student in the same year (simulating conflicting state)
      await mockDb.collection("enrollments").insertOne({
        studentId,
        academicYear: currentYear,
        classification: "Regular",
        grade: "ሁለተኛ ክፍል",
        uniqueId: `${uniqueId}-A`,
        status: "active",
        isCurrent: true,
      });

      await mockDb.collection("enrollments").insertOne({
        studentId,
        academicYear: currentYear,
        classification: "Regular",
        grade: "ሁለተኛ ክፍል",
        uniqueId: `${uniqueId}-B`,
        status: "active",
        isCurrent: true,
      });

      const rosterResult = await resolveAttendanceRoster(
        {
          academicYear: currentYear,
          date: `${currentYear}-01-15`,
        },
        mockDb,
      );

      expect(rosterResult.conflictCount).toBeGreaterThanOrEqual(1);
      const studentEntry = rosterResult.students.find((s) => s.uniqueId.startsWith(uniqueId));
      expect(studentEntry).toBeDefined();
      expect(studentEntry?.hasConflict).toBe(true);
      expect(studentEntry?.conflictReason).toContain("Multiple active enrollments");
    });

    it("detectCalendarType accurately detects Ethiopian vs Gregorian calendar formats", () => {
      expect(detectCalendarType("5 Meskerem 2017")).toBe("ethiopian");
      expect(detectCalendarType("5 መስከረም 2017")).toBe("ethiopian");
      expect(detectCalendarType("2017-13-05")).toBe("ethiopian");
      expect(detectCalendarType("2026-10-30", "gregorian")).toBe("gregorian");
      expect(detectCalendarType("2017-02-15")).toBe("ethiopian");
    });
  });
});
