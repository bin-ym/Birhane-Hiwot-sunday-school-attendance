import {
  fetchAttendanceForDate,
  fetchSchedulesForDate,
  fetchStudents,
} from "./api";
import { getUser, normalizeGrades } from "./settings";
import type { AttendanceRecord, StudentRecord } from "../types";
import { formatEthiopianDate } from "./ethiopianDate";

function mapStudent(raw: Record<string, unknown>): StudentRecord {
  return {
    id: String(raw._id || raw.id || ""),
    uniqueId: String(
      raw.Unique_ID || raw.uniqueId || raw.unique_id || raw._id || "",
    ),
    firstName: String(raw.First_Name || raw.firstName || raw.name || ""),
    fatherName: String(raw.Father_Name || raw.fatherName || ""),
    grade: String(raw.Grade || raw.grade || ""),
    academicYear: String(raw.Academic_Year || raw.academicYear || ""),
    sex: String(raw.Sex || raw.sex || ""),
  };
}

export async function fullSync(date: string): Promise<{
  students: StudentRecord[];
  attendance: AttendanceRecord[];
  schedule: { id: string; classSessionId?: string } | null;
}> {
  const user = await getUser();
  if (!user) throw new Error("Not logged in");

  const grades = normalizeGrades(user.grade);
  if (
    grades.length === 0 &&
    user.role !== "Super Admin" &&
    user.role !== "HR Admin"
  ) {
    throw new Error("No grade assigned to this account");
  }

  const [rawStudents, rawAttendance, schedules] = await Promise.all([
    fetchStudents(grades),
    fetchAttendanceForDate(date).catch(() => []),
    fetchSchedulesForDate(date, grades).catch(() => []),
  ]);
  const studentList = Array.isArray(rawStudents)
    ? (rawStudents as Record<string, unknown>[])
    : [];
  const students = studentList.map(mapStudent);
  const studentIds = new Set(students.map((student) => student.id));
  const attendanceList = Array.isArray(rawAttendance) ? rawAttendance : [];
  const attendance = (
    attendanceList as Array<{
      studentId: string;
      date: string;
      present: boolean;
      hasPermission: boolean;
      reason?: string;
      markedBy?: string;
      timestamp?: string;
    }>
  )
    .filter((record) => studentIds.has(record.studentId))
    .map((record) => ({
      studentId: record.studentId,
      date: record.date,
      present: record.present,
      hasPermission: record.hasPermission,
      reason: record.reason || "",
      markedBy: record.markedBy || user.email,
      timestamp: record.timestamp || formatEthiopianDate(new Date()),
    }));

  const schedule = schedules.find((item) => item.status !== "cancelled");
  return {
    students,
    attendance,
    schedule: schedule
      ? {
          id: String(schedule._id),
          classSessionId: schedule.classSessionId
            ? String(schedule.classSessionId)
            : undefined,
        }
      : null,
  };
}
