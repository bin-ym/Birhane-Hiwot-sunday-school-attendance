import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireAuth, sanitizeError } from "@/lib/apiAuth";
import { getDb } from "@/lib/mongodb";
import type { Attendance, Enrollment, Student, StudentResult } from "@/lib/models";
import { getActiveEnrollmentForCurrentYear } from "@/lib/enrollmentService";

export async function GET(req: NextRequest) {
  const { token, error } = await requireAuth(req);
  if (error) return error;
  if (String(token.role || "") !== "Student") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const studentId = String(token.studentId || "");
  if (!ObjectId.isValid(studentId)) {
    return NextResponse.json({ error: "Student account is not linked." }, { status: 403 });
  }

  try {
    const db = await getDb();
    const studentObjectId = new ObjectId(studentId);
    const student = await db.collection<Student>("students").findOne({ _id: studentObjectId });
    if (!student) {
      return NextResponse.json({ error: "Student record not found." }, { status: 404 });
    }

    const uniqueId = String(student.Unique_ID || "");
    const studentKeys = [studentId, uniqueId].filter(Boolean);
    const [attendance, results, payments, enrollment] = await Promise.all([
      db.collection<Attendance>("attendance")
        .find({ studentId: { $in: studentKeys } })
        .sort({ date: -1 })
        .limit(120)
        .toArray(),
      db.collection<StudentResult>("student_results")
        .find({ studentId: { $in: studentKeys } })
        .sort({ recordedDate: -1 })
        .limit(100)
        .toArray(),
      db.collection("payments")
        .find({ studentId: { $in: studentKeys } })
        .sort({ date: -1, academicYear: -1 })
        .limit(50)
        .toArray(),
      getActiveEnrollmentForCurrentYear(studentId).catch(() => null),
    ]);

    const present = attendance.filter((record) => record.present).length;
    const absent = attendance.filter((record) => !record.present).length;
    const paidPayments = payments.filter((record: any) => record.status === "Paid").length;

    return NextResponse.json({
      student: {
        id: student._id.toString(),
        uniqueId,
        name: [student.First_Name, student.Father_Name, student.Grandfather_Name].filter(Boolean).join(" "),
        christianName: student.Christian_Name,
        photoDataUrl: student.photo_data_url,
        grade: student.Grade,
        classSessionName: student.classSessionName,
        classification: student.Classification,
        academicYear: student.Academic_Year,
        phone: student.Phone_Number,
        address: student.Address,
        status: student.status,
      },
      summary: {
        attendanceRecords: attendance.length,
        present,
        absent,
        resultsCount: results.length,
        paidPayments,
      },
      attendance: attendance.map((record) => ({
        date: record.date,
        present: record.present,
        hasPermission: record.hasPermission,
        reason: record.reason,
      })),
      results: results.map((result) => ({
        id: result._id?.toString(),
        subjectName: result.subjectName,
        academicYear: result.academicYear,
        assignment1: result.assignment1,
        assignment2: result.assignment2,
        midTest: result.midTest,
        finalExam: result.finalExam,
        totalScore: result.totalScore,
        average: result.average,
        grade: result.grade,
        remarks: result.remarks,
        recordedDate: result.recordedDate,
      })),
      payments,
      enrollment,
    });
  } catch (err) {
    return NextResponse.json({ error: sanitizeError(err) }, { status: 500 });
  }
}
