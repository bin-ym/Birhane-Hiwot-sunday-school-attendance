import { summarizeMonthlyAttendance } from "@/lib/monthlyAttendanceReport";
import type { Attendance } from "@/lib/models";

describe("monthly attendance report risk calculation", () => {
  const students = [
    {
      studentId: "student-1",
      uniqueId: "BH-001",
      firstName: "A",
      fatherName: "One",
      grade: "Grade 7",
      classSessionName: "Saturday",
    },
    {
      studentId: "student-2",
      uniqueId: "BH-002",
      firstName: "B",
      fatherName: "Two",
      grade: "Grade 7",
      classSessionName: "Saturday",
    },
  ];

  it("counts unique absent days, excludes excused absences, and flags only absences above two", () => {
    const records: Attendance[] = [
      { studentId: "student-1", date: "1 መስከረም 2018", present: false, hasPermission: false },
      { studentId: "student-1", date: "1 መስከረም 2018", present: false, hasPermission: false },
      { studentId: "student-1", date: "2 መስከረም 2018", present: false, hasPermission: true },
      { studentId: "student-1", date: "3 መስከረም 2018", present: false, hasPermission: false },
      { studentId: "student-1", date: "4 መስከረም 2018", present: true, hasPermission: false },
      { studentId: "student-1", date: "4 መስከረም 2018", present: false, hasPermission: false },
      { studentId: "student-2", date: "1 መስከረም 2018", present: false, hasPermission: false },
      { studentId: "student-2", date: "2 መስከረም 2018", present: false, hasPermission: false },
      { studentId: "student-2", date: "3 መስከረም 2018", present: false, hasPermission: false },
      { studentId: "student-2", date: "3 መስከረም 2018", present: false, hasPermission: false },
    ];

    const result = summarizeMonthlyAttendance(students, records);

    expect(result.students[0]).toMatchObject({
      absentDays: 2,
      excusedDays: 1,
      presentDays: 1,
      totalAttendanceRecords: 6,
      atRisk: false,
    });
    expect(result.students[1]).toMatchObject({
      absentDays: 3,
      totalAttendanceRecords: 4,
      atRisk: true,
    });
    expect(result.totals.atRiskCount).toBe(1);
    expect(result.gradeSummaries).toEqual([
      expect.objectContaining({
        grade: "Grade 7",
        totalRegisteredStudents: 2,
        presentStudents: 1,
        absentStudents: 2,
        totalAttendanceRecords: 10,
      }),
    ]);
  });
});
