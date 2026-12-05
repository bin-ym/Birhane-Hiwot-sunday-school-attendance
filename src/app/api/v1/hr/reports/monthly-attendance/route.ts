import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { ETHIOPIAN_MONTHS } from "@/lib/utils";
import { requireRole, sanitizeError } from "@/lib/apiAuth";
import { ObjectId } from "mongodb";
import type { Attendance } from "@/lib/models";
import { summarizeMonthlyAttendance } from "@/lib/monthlyAttendanceReport";

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(req: NextRequest) {
  const { error } = await requireRole(req, "Super Admin", "HR Admin");
  if (error) return error;

  const academicYear = req.nextUrl.searchParams.get("academicYear") || "";
  const monthNumber = Number(req.nextUrl.searchParams.get("month"));
  const gradeFilter = req.nextUrl.searchParams.get("grade") || "";
  const classSessionFilter = req.nextUrl.searchParams.get("classSessionId") || "";
  if (!/^\d{4}$/.test(academicYear) || !Number.isInteger(monthNumber) || monthNumber < 1 || monthNumber > 13) {
    return NextResponse.json(
      { error: "A valid academicYear and Ethiopian month are required" },
      { status: 400 },
    );
  }

  try {
    const db = await getDb();
    const month = ETHIOPIAN_MONTHS[monthNumber - 1];
    const studentQuery: Record<string, unknown> = {
      Academic_Year: { $regex: `^${academicYear}(?:\\s|$)` },
    };
    if (gradeFilter) studentQuery.Grade = gradeFilter;
    if (classSessionFilter) {
      studentQuery.classSessionId = ObjectId.isValid(classSessionFilter)
        ? { $in: [classSessionFilter, new ObjectId(classSessionFilter)] }
        : classSessionFilter;
    }

    const students = await db
      .collection("students")
      .find(studentQuery, {
          projection: {
            Unique_ID: 1,
            First_Name: 1,
            Father_Name: 1,
            Grandfather_Name: 1,
            Grade: 1,
            Classification: 1,
            classSessionId: 1,
            classSessionName: 1,
          },
        })
      .toArray();

    const studentIds = students.map((student) => student._id.toString());
    const [attendance, payments, sessions, settings] = studentIds.length
      ? await Promise.all([
          db
            .collection<Attendance>("attendance")
            .find({
              studentId: { $in: studentIds },
              $or: [
                {
                  date: {
                    $regex: new RegExp(
                      `\\s${escapeRegex(month)}\\s${academicYear}$`,
                      "i",
                    ),
                  },
                },
                {
                  date: {
                    $regex: `^${academicYear}-${String(monthNumber).padStart(2, "0")}-`,
                  },
                },
              ],
            })
            .toArray(),
          db
            .collection("payment_status")
            .find({ academicYear, studentId: { $in: studentIds } })
            .toArray(),
          db.collection("class_sessions").find({ academicYear }).toArray(),
          db
            .collection<{ _id: string; atRiskAbsenceThreshold?: number }>(
              "system_settings",
            )
            .findOne({ _id: "general" }),
        ])
      : [[], [], [], null];

    const sessionsById = new Map(
      sessions.map((session) => [String(session._id), session]),
    );
    const configuredThreshold = Number(settings?.atRiskAbsenceThreshold);
    const riskThreshold =
      Number.isInteger(configuredThreshold) && configuredThreshold >= 0
        ? configuredThreshold
        : 2;
    const monthlySummary = summarizeMonthlyAttendance(
      students.map((student) => {
        const session = sessionsById.get(String(student.classSessionId || ""));
        return {
          studentId: student._id.toString(),
          uniqueId: student.Unique_ID || "",
          firstName: student.First_Name || "",
          fatherName: student.Father_Name || "",
          grandfatherName: student.Grandfather_Name || "",
          grade: student.Grade || "",
          classification: student.Classification || "Regular",
          classSessionId: student.classSessionId
            ? String(student.classSessionId)
            : undefined,
          classSessionName:
            student.classSessionName || session?.nameAmharic || session?.name || "",
        };
      }),
      attendance,
      riskThreshold,
    );

    const paymentByStudent = new Map(payments.map((record) => [record.studentId, record]));
    const rows = monthlySummary.students.map((summaryRow) => {
      const studentId = summaryRow.studentId;
      const monthPayment = paymentByStudent.get(studentId)?.data?.[month];
      const paymentStatus =
        typeof monthPayment === "string"
          ? monthPayment
          : monthPayment?.status || "Not Paid";

      return {
        studentId,
        uniqueId: summaryRow.uniqueId,
        name: summaryRow.name,
        grade: summaryRow.grade,
        classification: summaryRow.classification || "Regular",
        classSessionId: summaryRow.classSessionId || "",
        classSessionName: summaryRow.classSessionName || "",
        presentDays: summaryRow.presentDays,
        absentDays: summaryRow.absentDays,
        excusedDays: summaryRow.excusedDays,
        totalAttendanceRecords: summaryRow.totalAttendanceRecords,
        attendanceRate: summaryRow.attendanceRate,
        atRisk: summaryRow.atRisk,
        paymentStatus,
        paymentAmount:
          typeof monthPayment === "object" && monthPayment !== null
            ? monthPayment.amount || ""
            : "",
      };
    });

    rows.sort(
      (left, right) =>
        right.absentDays - left.absentDays || left.name.localeCompare(right.name),
    );

    return NextResponse.json(
      {
        academicYear,
        month,
        riskThreshold,
        gradeSummaries: monthlySummary.gradeSummaries,
        totals: {
          students: rows.length,
          presentStudents: monthlySummary.totals.presentStudents,
          absentStudents: monthlySummary.totals.absentStudents,
          presentDays: monthlySummary.totals.presentDays,
          absentDays: monthlySummary.totals.absentDays,
          excusedDays: monthlySummary.totals.excusedDays,
          totalAttendanceRecords: monthlySummary.totals.totalAttendanceRecords,
          attendancePercentage: monthlySummary.totals.attendancePercentage,
          atRiskCount: monthlySummary.totals.atRiskCount,
          absentThreeOrMore: monthlySummary.totals.atRiskCount,
          unpaidStudents: rows.filter((row) => row.paymentStatus !== "Paid").length,
        },
        students: rows,
      },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json({ error: sanitizeError(err) }, { status: 500 });
  }
}