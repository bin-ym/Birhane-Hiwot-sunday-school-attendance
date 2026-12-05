import type { Attendance } from "@/lib/models";

export interface MonthlyReportStudent {
  studentId: string;
  uniqueId: string;
  firstName: string;
  fatherName: string;
  grandfatherName?: string;
  grade: string;
  classification?: string;
  classSessionId?: string;
  classSessionName?: string;
}

export interface MonthlyAttendanceRow extends MonthlyReportStudent {
  name: string;
  presentDays: number;
  absentDays: number;
  excusedDays: number;
  totalAttendanceRecords: number;
  attendanceRate: number;
  atRisk: boolean;
}

export interface MonthlyGradeSummary {
  grade: string;
  totalRegisteredStudents: number;
  presentStudents: number;
  absentStudents: number;
  totalAttendanceRecords: number;
  attendancePercentage: number;
}

export function summarizeMonthlyAttendance(
  students: MonthlyReportStudent[],
  attendance: Attendance[],
  absenceThreshold = 2,
): {
  students: MonthlyAttendanceRow[];
  gradeSummaries: MonthlyGradeSummary[];
  totals: {
    students: number;
    presentStudents: number;
    absentStudents: number;
    presentDays: number;
    absentDays: number;
    excusedDays: number;
    totalAttendanceRecords: number;
    attendancePercentage: number;
    atRiskCount: number;
  };
} {
  const threshold =
    Number.isInteger(absenceThreshold) && absenceThreshold >= 0
      ? absenceThreshold
      : 2;
  const datesByStudent = new Map<string, Map<string, Attendance[]>>();

  for (const record of attendance) {
    const dateKey = String(record.date || "").trim().replace(/\s+/g, " ");
    if (!record.studentId || !dateKey) continue;
    let dates = datesByStudent.get(record.studentId);
    if (!dates) {
      dates = new Map<string, Attendance[]>();
      datesByStudent.set(record.studentId, dates);
    }
    const dateRecords = dates.get(dateKey) || [];
    dateRecords.push(record);
    dates.set(dateKey, dateRecords);
  }

  const rows = students.map((student): MonthlyAttendanceRow => {
    const studentDates = datesByStudent.get(student.studentId);
    let presentDays = 0;
    let absentDays = 0;
    let excusedDays = 0;

    for (const dateRecords of studentDates?.values() || []) {
      if (dateRecords.some((record) => record.present)) {
        presentDays += 1;
      } else if (dateRecords.some((record) => record.hasPermission)) {
        excusedDays += 1;
      } else {
        absentDays += 1;
      }
    }

    const recordedDays = presentDays + absentDays;
    return {
      ...student,
      name: [student.firstName, student.fatherName, student.grandfatherName]
        .filter(Boolean)
        .join(" "),
      presentDays,
      absentDays,
      excusedDays,
      totalAttendanceRecords:
        Array.from(studentDates?.values() || []).reduce(
          (total, dateRecords) => total + dateRecords.length,
          0,
        ),
      attendanceRate: recordedDays
        ? Math.round((presentDays / recordedDays) * 1000) / 10
        : 0,
      atRisk: absentDays > threshold,
    };
  });

  const summaryByGrade = new Map<string, MonthlyGradeSummary>();
  for (const row of rows) {
    const grade = row.grade || "Unassigned";
    const summary = summaryByGrade.get(grade) || {
      grade,
      totalRegisteredStudents: 0,
      presentStudents: 0,
      absentStudents: 0,
      totalAttendanceRecords: 0,
      attendancePercentage: 0,
    };
    summary.totalRegisteredStudents += 1;
    if (row.presentDays > 0) summary.presentStudents += 1;
    if (row.absentDays > 0) summary.absentStudents += 1;
    summary.totalAttendanceRecords += row.totalAttendanceRecords;
    summaryByGrade.set(grade, summary);
  }

  const gradeDays = new Map<string, { present: number; recorded: number }>();
  for (const row of rows) {
    const grade = row.grade || "Unassigned";
    const days = gradeDays.get(grade) || { present: 0, recorded: 0 };
    days.present += row.presentDays;
    days.recorded += row.presentDays + row.absentDays;
    gradeDays.set(grade, days);
  }
  const gradeSummaries = Array.from(summaryByGrade.values()).map((summary) => {
    const days = gradeDays.get(summary.grade) || { present: 0, recorded: 0 };
    return {
      ...summary,
      attendancePercentage: days.recorded
        ? Math.round((days.present / days.recorded) * 1000) / 10
        : 0,
    };
  });

  const presentDays = rows.reduce((total, row) => total + row.presentDays, 0);
  const absentDays = rows.reduce((total, row) => total + row.absentDays, 0);
  const excusedDays = rows.reduce((total, row) => total + row.excusedDays, 0);
  const totalAttendanceRecords = rows.reduce(
    (total, row) => total + row.totalAttendanceRecords,
    0,
  );
  const recordedDays = presentDays + absentDays;

  return {
    students: rows,
    gradeSummaries,
    totals: {
      students: rows.length,
      presentStudents: rows.filter((row) => row.presentDays > 0).length,
      absentStudents: rows.filter((row) => row.absentDays > 0).length,
      presentDays,
      absentDays,
      excusedDays,
      totalAttendanceRecords,
      attendancePercentage: recordedDays
        ? Math.round((presentDays / recordedDays) * 1000) / 10
        : 0,
      atRiskCount: rows.filter((row) => row.atRisk).length,
    },
  };
}
