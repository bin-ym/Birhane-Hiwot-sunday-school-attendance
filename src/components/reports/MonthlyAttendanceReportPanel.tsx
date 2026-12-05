"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import { GRADE_OPTIONS } from "@/lib/constants";
import { ETHIOPIAN_MONTHS, getCurrentEthiopianYear, gregorianToEthiopian } from "@/lib/utils";
import { exportToPDF } from "@/lib/pdfExport";

interface AttendanceStudentRow {
  studentId: string;
  uniqueId: string;
  name: string;
  grade: string;
  classSessionId: string;
  classSessionName: string;
  presentDays: number;
  absentDays: number;
  excusedDays: number;
  totalAttendanceRecords: number;
  attendanceRate: number;
  atRisk: boolean;
}

interface GradeSummary {
  grade: string;
  totalRegisteredStudents: number;
  presentStudents: number;
  absentStudents: number;
  totalAttendanceRecords: number;
  attendancePercentage: number;
}

interface MonthlyAttendanceResponse {
  academicYear: string;
  month: string;
  riskThreshold: number;
  gradeSummaries: GradeSummary[];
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
  students: AttendanceStudentRow[];
}

interface ClassSessionOption {
  _id: string;
  name: string;
  nameAmharic: string;
}

export function MonthlyAttendanceReportPanel({ basePath }: { basePath: string }) {
  const currentYear = getCurrentEthiopianYear();
  const currentMonth = gregorianToEthiopian(new Date()).month;
  const [year, setYear] = useState(String(currentYear));
  const [month, setMonth] = useState(currentMonth);
  const [grade, setGrade] = useState("");
  const [classSessionId, setClassSessionId] = useState("");
  const [search, setSearch] = useState("");
  const [sessions, setSessions] = useState<ClassSessionOption[]>([]);
  const [report, setReport] = useState<MonthlyAttendanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/v1/class-sessions?academicYear=${encodeURIComponent(year)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Failed to load class/session filter options.");
        return response.json() as Promise<ClassSessionOption[]>;
      })
      .then((result) => {
        if (active) setSessions(Array.isArray(result) ? result : []);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Failed to load class/session filter options.");
      });
    return () => {
      active = false;
    };
  }, [year]);

  const reportUrl = useMemo(() => {
    const params = new URLSearchParams({ academicYear: year, month: String(month) });
    if (grade) params.set("grade", grade);
    if (classSessionId) params.set("classSessionId", classSessionId);
    return `/api/v1/hr/reports/monthly-attendance?${params}`;
  }, [year, month, grade, classSessionId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetch(reportUrl)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result?.error || "Failed to load monthly attendance report.");
        return result as MonthlyAttendanceResponse;
      })
      .then((result) => {
        if (active) setReport(result);
      })
      .catch((cause) => {
        if (active) {
          setReport(null);
          setError(cause instanceof Error ? cause.message : "Failed to load monthly attendance report.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reportUrl]);

  const riskStudents = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return (report?.students || []).filter((student) => {
      if (!student.atRisk) return false;
      return !query || [student.uniqueId, student.name, student.grade, student.classSessionName]
        .some((value) => value.toLocaleLowerCase().includes(query));
    });
  }, [report, search]);

  const exportExcel = () => {
    if (!report) return;
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(report.gradeSummaries), "Grade Summary");
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(report.students), "Student Details");
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(riskStudents.map((student) => ({
        studentId: student.uniqueId,
        name: student.name,
        grade: student.grade,
        classSession: student.classSessionName,
        totalAbsences: student.absentDays,
        attendanceRate: student.attendanceRate,
        riskStatus: "Student at Risk",
      }))),
      "Students at Risk",
    );
    XLSX.writeFile(workbook, `Attendance_${year}_${ETHIOPIAN_MONTHS[month - 1]}.xlsx`);
  };

  const exportPdf = () => {
    if (!report) return;
    const rows = [
      ...report.gradeSummaries.map((summary) => ({
        section: "Grade Summary",
        studentId: "",
        name: "",
        grade: summary.grade,
        classSession: "",
        registered: summary.totalRegisteredStudents,
        present: summary.presentStudents,
        absent: summary.absentStudents,
        records: summary.totalAttendanceRecords,
        rate: `${summary.attendancePercentage}%`,
        risk: "",
      })),
      ...report.students.map((student) => ({
        section: "Student Details",
        studentId: student.uniqueId,
        name: student.name,
        grade: student.grade,
        classSession: student.classSessionName,
        registered: "",
        present: student.presentDays,
        absent: student.absentDays,
        records: student.totalAttendanceRecords,
        rate: `${student.attendanceRate}%`,
        risk: student.atRisk ? "Student at Risk" : "",
      })),
      ...riskStudents.map((student) => ({
        section: "Students at Risk",
        studentId: student.uniqueId,
        name: student.name,
        grade: student.grade,
        classSession: student.classSessionName,
        registered: "",
        present: student.presentDays,
        absent: student.absentDays,
        records: student.totalAttendanceRecords,
        rate: `${student.attendanceRate}%`,
        risk: "Student at Risk",
      })),
    ];
    exportToPDF({
      data: rows,
      columns: [
        { header: "Section", dataKey: "section" },
        { header: "Student ID", dataKey: "studentId" },
        { header: "Student Name", dataKey: "name" },
        { header: "Grade", dataKey: "grade" },
        { header: "Class / Session", dataKey: "classSession" },
        { header: "Registered", dataKey: "registered" },
        { header: "Present", dataKey: "present" },
        { header: "Absent", dataKey: "absent" },
        { header: "Records", dataKey: "records" },
        { header: "Attendance Rate", dataKey: "rate" },
        { header: "Risk Status", dataKey: "risk" },
      ],
      title: "Monthly Attendance Report",
      filename: `Attendance_${year}_${ETHIOPIAN_MONTHS[month - 1]}`,
      subtitle: `${ETHIOPIAN_MONTHS[month - 1]} ${year} EC`,
      filters: { Grade: grade || "All", "Class / Session": classSessionId || "All" },
    });
  };

  return (
    <section className="space-y-5 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:rounded-3xl sm:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Monthly Attendance Report</h2>
          <p className="mt-1 text-sm text-gray-500">Attendance totals, grade summaries, and students requiring follow-up.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={exportExcel} disabled={loading || !report?.students.length} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">Export Excel</button>
          <button type="button" onClick={exportPdf} disabled={loading || !report?.students.length} className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">Export PDF</button>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-xs font-semibold text-gray-600">Academic year
          <select value={year} onChange={(event) => { setYear(event.target.value); setClassSessionId(""); }} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
            {[...Array(7)].map((_, index) => String(currentYear + 1 - index)).map((option) => <option key={option} value={option}>{option} EC</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-gray-600">Month
          <select value={month} onChange={(event) => setMonth(Number(event.target.value))} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
            {ETHIOPIAN_MONTHS.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-gray-600">Grade
          <select value={grade} onChange={(event) => setGrade(event.target.value)} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
            <option value="">All grades</option>
            {GRADE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-gray-600">Class / Session
          <select value={classSessionId} onChange={(event) => setClassSessionId(event.target.value)} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
            <option value="">All classes / sessions</option>
            {sessions.map((session) => <option key={session._id} value={session._id}>{session.nameAmharic || session.name}</option>)}
          </select>
        </label>
      </div>

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {loading ? (
        <div className="py-12 text-center text-sm text-gray-500">Loading monthly attendance report…</div>
      ) : report ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {[
              ["Registered", report.totals.students],
              ["Present students", report.totals.presentStudents],
              ["Students with absences", report.totals.absentStudents],
              ["Attendance rate", `${report.totals.attendancePercentage}%`],
              ["Attendance records", report.totals.totalAttendanceRecords],
              [`At risk (> ${report.riskThreshold})`, report.totals.atRiskCount],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-xl border border-gray-200 bg-gray-50 p-3">
                <p className="text-xs text-gray-500">{label}</p>
                <p className="mt-1 text-xl font-bold text-gray-900">{value}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-gray-500">Daily totals: {report.totals.presentDays} present · {report.totals.absentDays} absent · {report.totals.excusedDays} excused.</p>

          <div className="overflow-x-auto rounded-xl border border-gray-200">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-600">
                <tr><th className="px-3 py-3">Grade</th><th className="px-3 py-3">Registered</th><th className="px-3 py-3">Present</th><th className="px-3 py-3">Absent</th><th className="px-3 py-3">Records</th><th className="px-3 py-3">Attendance</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {report.gradeSummaries.map((summary) => (
                  <tr key={summary.grade}><td className="px-3 py-3 font-semibold">{summary.grade}</td><td className="px-3 py-3">{summary.totalRegisteredStudents}</td><td className="px-3 py-3">{summary.presentStudents}</td><td className="px-3 py-3">{summary.absentStudents}</td><td className="px-3 py-3">{summary.totalAttendanceRecords}</td><td className="px-3 py-3">{summary.attendancePercentage}%</td></tr>
                ))}
                {report.gradeSummaries.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-gray-500">No grade summaries found.</td></tr>}
              </tbody>
            </table>
          </div>

          <div className="overflow-hidden rounded-xl border border-red-200">
            <div className="flex flex-col gap-3 bg-red-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div><h3 className="font-bold text-red-900">Students at Risk</h3><p className="text-xs text-red-700">More than {report.riskThreshold} unique absent days.</p></div>
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search students at risk" placeholder="Search at-risk students" className="rounded-lg border border-red-200 px-3 py-2 text-sm" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] text-left text-sm">
                <thead className="bg-white text-xs uppercase text-gray-600"><tr><th className="px-3 py-3">Student ID</th><th className="px-3 py-3">Student</th><th className="px-3 py-3">Grade</th><th className="px-3 py-3">Class / Session</th><th className="px-3 py-3">Absences</th><th className="px-3 py-3">Attendance</th><th className="px-3 py-3">Risk Status</th></tr></thead>
                <tbody className="divide-y divide-red-100">
                  {riskStudents.map((student) => (
                    <tr key={student.studentId} className="bg-red-50/60 hover:bg-red-100">
                      <td className="px-3 py-3"><Link className="font-semibold text-blue-700 hover:underline" href={`${basePath}/${student.studentId}`}>{student.uniqueId}</Link></td>
                      <td className="px-3 py-3">{student.name}</td><td className="px-3 py-3">{student.grade}</td><td className="px-3 py-3">{student.classSessionName || "—"}</td><td className="px-3 py-3 font-bold text-red-700">{student.absentDays}</td><td className="px-3 py-3">{student.attendanceRate}%</td><td className="px-3 py-3"><span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-800">Student at Risk</span></td>
                    </tr>
                  ))}
                  {riskStudents.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-gray-500">No at-risk students match this search.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-gray-200">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-600"><tr><th className="px-3 py-3">Student ID</th><th className="px-3 py-3">Student</th><th className="px-3 py-3">Grade</th><th className="px-3 py-3">Class / Session</th><th className="px-3 py-3">Present</th><th className="px-3 py-3">Absent</th><th className="px-3 py-3">Excused</th><th className="px-3 py-3">Attendance</th></tr></thead>
              <tbody className="divide-y divide-gray-100">
                {report.students.map((student) => <tr key={student.studentId}><td className="px-3 py-3"><Link className="font-semibold text-blue-700 hover:underline" href={`${basePath}/${student.studentId}`}>{student.uniqueId}</Link></td><td className="px-3 py-3">{student.name}</td><td className="px-3 py-3">{student.grade}</td><td className="px-3 py-3">{student.classSessionName || "—"}</td><td className="px-3 py-3">{student.presentDays}</td><td className="px-3 py-3">{student.absentDays}</td><td className="px-3 py-3">{student.excusedDays}</td><td className="px-3 py-3">{student.attendanceRate}%</td></tr>)}
                {report.students.length === 0 && <tr><td colSpan={8} className="px-3 py-6 text-center text-gray-500">No students found for this period.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  );
}
