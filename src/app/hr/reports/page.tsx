"use client";

import { useEffect, useState, useMemo } from "react";
import { Student, User } from "@/lib/models";
import {
  academicYearMatchesEthiopian,
  getCurrentEthiopianYear,
} from "@/lib/utils";
import {
  ReportPageLayout,
  ReportSection,
  ReportStatCard,
  ReportStatGrid,
  ExportButton,
  Skeleton,
  ReportFilters,
} from "@/components/reports/ReportPageLayout";
import { Users, GraduationCap, FileText } from "lucide-react";

import { exportToExcel } from "@/lib/excelExport";
import { exportToPDF } from "@/lib/pdfExport";
import { safeFetch } from "@/lib/safeFetch";
import { ETHIOPIAN_MONTHS, gregorianToEthiopian } from "@/lib/utils";
import { GRADE_OPTIONS } from "@/lib/constants";
import * as XLSX from "xlsx";
import Link from "next/link";

interface MonthlyStudentReportRow {
  studentId: string;
  uniqueId: string;
  name: string;
  grade: string;
  classification: string;
  classSessionId: string;
  classSessionName: string;
  presentDays: number;
  absentDays: number;
  excusedDays: number;
  totalAttendanceRecords: number;
  attendanceRate: number;
  atRisk: boolean;
  paymentStatus: string;
  paymentAmount: string | number;
}

interface MonthlyGradeSummary {
  grade: string;
  totalRegisteredStudents: number;
  presentStudents: number;
  absentStudents: number;
  totalAttendanceRecords: number;
  attendancePercentage: number;
}

interface MonthlyReportData {
  academicYear: string;
  month: string;
  riskThreshold: number;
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
    unpaidStudents: number;
  };
  students: MonthlyStudentReportRow[];
}

interface ReportClassSession {
  _id: string;
  name: string;
  nameAmharic: string;
}

export default function HRReportsDashboard() {
  const ecYear = getCurrentEthiopianYear();
  const [students, setStudents] = useState<Student[]>([]);
  const [facilitators, setFacilitators] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<{ academicYear?: string }>({});
  const currentEthiopianDate = gregorianToEthiopian(new Date());
  const [reportYear, setReportYear] = useState(String(ecYear));
  const [reportMonth, setReportMonth] = useState(currentEthiopianDate.month);
  const [reportGrade, setReportGrade] = useState("");
  const [reportClassSession, setReportClassSession] = useState("");
  const [riskSearch, setRiskSearch] = useState("");
  const [reportClassSessions, setReportClassSessions] = useState<ReportClassSession[]>([]);
  const [sessionOptionsError, setSessionOptionsError] = useState<string | null>(null);
  const [monthlyReport, setMonthlyReport] = useState<MonthlyReportData | null>(null);
  const [monthlyLoading, setMonthlyLoading] = useState(true);
  const [monthlyError, setMonthlyError] = useState<string | null>(null);

  // Students are fetched server-side filtered by academic year.
  const studentsUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (filters.academicYear) params.append("academicYear", filters.academicYear);
    const qs = params.toString();
    return `/api/v1/students${qs ? `?${qs}` : ""}`;
  }, [filters]);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      safeFetch<any[]>(studentsUrl, []),
      safeFetch<any[]>('/api/v1/facilitators', []),
    ]).then(([s, f]) => {
      setStudents(Array.isArray(s) ? s : []);
      setFacilitators(Array.isArray(f) ? f : []);
    }).finally(() => setLoading(false));
  }, [studentsUrl]);

  useEffect(() => {
    let active = true;
    setSessionOptionsError(null);
    fetch(`/api/v1/class-sessions?academicYear=${encodeURIComponent(reportYear)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Failed to load class/session options");
        return response.json() as Promise<ReportClassSession[]>;
      })
      .then((sessions) => {
        if (active) setReportClassSessions(Array.isArray(sessions) ? sessions : []);
      })
      .catch((error) => {
        if (active) {
          setReportClassSessions([]);
          setSessionOptionsError(error instanceof Error ? error.message : "Failed to load class/session options");
        }
      });
    return () => {
      active = false;
    };
  }, [reportYear]);

  const monthlyReportUrl = useMemo(() => {
    const params = new URLSearchParams({
      academicYear: reportYear,
      month: String(reportMonth),
    });
    if (reportGrade) params.set("grade", reportGrade);
    if (reportClassSession) params.set("classSessionId", reportClassSession);
    return `/api/v1/hr/reports/monthly-attendance?${params.toString()}`;
  }, [reportYear, reportMonth, reportGrade, reportClassSession]);

  useEffect(() => {
    let active = true;
    setMonthlyLoading(true);
    setMonthlyError(null);
    fetch(monthlyReportUrl)
      .then(async (response) => {
        if (!response.ok) {
          const data = await response.json().catch(() => null);
          throw new Error(data?.error || "Failed to load monthly report");
        }
        return response.json() as Promise<MonthlyReportData>;
      })
      .then((data) => {
        if (active) setMonthlyReport(data);
      })
      .catch((error) => {
        if (active) {
          setMonthlyReport(null);
          setMonthlyError(error instanceof Error ? error.message : "Failed to load monthly report");
        }
      })
      .finally(() => {
        if (active) setMonthlyLoading(false);
      });

    return () => {
      active = false;
    };
  }, [monthlyReportUrl]);

  const reportYears = Array.from(
    new Set([
      String(ecYear),
      ...students
        .map((student) => String(student.Academic_Year).match(/\d{4}/)?.[0])
        .filter((year): year is string => Boolean(year)),
    ]),
  ).sort((left, right) => right.localeCompare(left));
  const searchedAtRiskStudents = useMemo(() => {
    const search = riskSearch.trim().toLocaleLowerCase();
    return (monthlyReport?.students || []).filter((student) => {
      if (!student.atRisk) return false;
      if (!search) return true;
      return [
        student.uniqueId,
        student.name,
        student.grade,
        student.classSessionName,
      ].some((value) => value.toLocaleLowerCase().includes(search));
    });
  }, [monthlyReport, riskSearch]);

  const exportFilteredMonthlyExcel = () => {
    if (!monthlyReport) return;
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(monthlyReport.gradeSummaries),
      "Grade Summary",
    );
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(monthlyReport.students),
      "Student Details",
    );
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(
        searchedAtRiskStudents.map((student) => ({
          studentId: student.uniqueId,
          name: student.name,
          grade: student.grade,
          classSession: student.classSessionName,
          totalAbsences: student.absentDays,
          attendanceRate: student.attendanceRate,
          riskStatus: "Student at Risk",
        })),
      ),
      "Students at Risk",
    );
    XLSX.writeFile(
      workbook,
      `Attendance_${reportYear}_${ETHIOPIAN_MONTHS[reportMonth - 1]}.xlsx`,
    );
  };

  const exportFilteredMonthlyPdf = () => {
    if (!monthlyReport) return;
    const pdfRows = [
      ...monthlyReport.gradeSummaries.map((summary) => ({
        section: "Grade Summary",
        studentId: "",
        name: "",
        grade: summary.grade,
        classSession: "",
        registered: summary.totalRegisteredStudents,
        present: summary.presentStudents,
        absent: summary.absentStudents,
        records: summary.totalAttendanceRecords,
        attendanceRate: `${summary.attendancePercentage}%`,
        riskStatus: "",
      })),
      ...monthlyReport.students.map((student) => ({
        section: "Student Details",
        studentId: student.uniqueId,
        name: student.name,
        grade: student.grade,
        classSession: student.classSessionName,
        registered: "",
        present: student.presentDays,
        absent: student.absentDays,
        records: student.totalAttendanceRecords,
        attendanceRate: `${student.attendanceRate}%`,
        riskStatus: student.atRisk ? "Student at Risk" : "",
      })),
      ...searchedAtRiskStudents.map((student) => ({
        section: "Students at Risk",
        studentId: student.uniqueId,
        name: student.name,
        grade: student.grade,
        classSession: student.classSessionName,
        registered: "",
        present: student.presentDays,
        absent: student.absentDays,
        records: student.totalAttendanceRecords,
        attendanceRate: `${student.attendanceRate}%`,
        riskStatus: "Student at Risk",
      })),
    ];
    exportToPDF({
      data: pdfRows,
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
        { header: "Attendance Rate", dataKey: "attendanceRate" },
        { header: "Risk Status", dataKey: "riskStatus" },
      ],
      title: "Monthly Attendance Report",
      filename: `Attendance_${reportYear}_${ETHIOPIAN_MONTHS[reportMonth - 1]}`,
      subtitle: `${ETHIOPIAN_MONTHS[reportMonth - 1]} ${reportYear} EC`,
      filters: {
        Grade: reportGrade || "All",
        "Class / Session": reportClassSession || "All",
      },
    });
  };

  // Students are already server-filtered; keep the memo as a cheap safety net.
  const filteredStudents = useMemo(() => students, [students]);

  const currentYearStudents = useMemo(
    () => filteredStudents.filter((st) =>
      academicYearMatchesEthiopian(String(st.Academic_Year), ecYear)),
    [filteredStudents, ecYear],
  );

  const totalEducationFacilitators = facilitators.filter(
    (f) => f.role === "Education Facilitator",
  ).length;
  const totalAttendanceFacilitators = facilitators.filter(
    (f) => f.role === "Attendance Facilitator",
  ).length;

  if (loading) {
    return (
      <ReportPageLayout
        badge="HR"
        title="Staffing & registry intelligence"
        subtitle="Loading data..."
        heroGradient="from-blue-950 via-indigo-900 to-slate-900"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      </ReportPageLayout>
    );
  }

  return (
    <ReportPageLayout
      badge="HR"
      title="Staffing & registry intelligence"
      subtitle="Cross-check facilitator accounts against the student body. Filter by academic year to narrow student data."
      heroGradient="from-blue-950 via-indigo-900 to-slate-900"
    >
      <ReportFilters
        grades={[]}
        onFilter={setFilters}
        showAcademicYear
        showGrade={false}
        showDateRange={false}
      />

      <ReportStatGrid>
        <ReportStatCard
          label="All students (API)"
          value={filteredStudents.length}
          hint="Filtered by academic year."
          valueClassName="text-blue-700"
          animate
        />
        <ReportStatCard
          label={`Students (${ecYear} EC)`}
          value={currentYearStudents.length}
          hint="Current Ethiopian academic year."
          valueClassName="text-emerald-700"
          animate
        />
        <ReportStatCard
          label="Education facilitators"
          value={totalEducationFacilitators}
          valueClassName="text-indigo-700"
          animate
        />
        <ReportStatCard
          label="Attendance facilitators"
          value={totalAttendanceFacilitators}
          valueClassName="text-violet-700"
          animate
        />
      </ReportStatGrid>

      <ReportSection title="Monthly attendance & payment">
        <div className="mb-5 flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm font-medium text-gray-700">
            Ethiopian year
            <select
              value={reportYear}
              onChange={(event) => {
                setReportYear(event.target.value);
                setReportClassSession("");
              }}
              className="min-w-32 rounded-lg border border-gray-300 bg-white px-3 py-2"
            >
              {reportYears.map((year) => (
                <option key={year} value={year}>{year} EC</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-gray-700">
            Month
            <select
              value={reportMonth}
              onChange={(event) => setReportMonth(Number(event.target.value))}
              className="min-w-40 rounded-lg border border-gray-300 bg-white px-3 py-2"
            >
              {ETHIOPIAN_MONTHS.map((month, index) => (
                <option key={month} value={index + 1}>{month}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-gray-700">
            Grade
            <select
              value={reportGrade}
              onChange={(event) => setReportGrade(event.target.value)}
              className="min-w-48 rounded-lg border border-gray-300 bg-white px-3 py-2"
            >
              <option value="">All grades</option>
              {GRADE_OPTIONS.map((grade) => (
                <option key={grade.value} value={grade.value}>{grade.label}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-gray-700">
            Class / Session
            <select
              value={reportClassSession}
              onChange={(event) => setReportClassSession(event.target.value)}
              className="min-w-48 rounded-lg border border-gray-300 bg-white px-3 py-2"
            >
              <option value="">All classes / sessions</option>
              {reportClassSessions.map((session) => (
                <option key={session._id} value={session._id}>
                  {session.nameAmharic || session.name}
                </option>
              ))}
            </select>
          </label>
          <ExportButton
            label="Export Excel"
            color="emerald"
            onClick={exportFilteredMonthlyExcel}
            disabled={monthlyLoading || !monthlyReport?.students.length}
          />
          <ExportButton
            label="Export PDF"
            color="blue"
            onClick={exportFilteredMonthlyPdf}
            disabled={monthlyLoading || !monthlyReport?.students.length}
          />
        </div>

        {sessionOptionsError && (
          <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {sessionOptionsError}
          </p>
        )}
        {monthlyError ? (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {monthlyError}
          </p>
        ) : monthlyLoading ? (
          <Skeleton className="h-40" />
        ) : monthlyReport ? (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
              <div className="rounded-lg border border-gray-200 p-3">
                <p className="text-xs text-gray-500">Students</p>
                <p className="mt-1 text-xl font-bold text-gray-900">{monthlyReport.totals.students}</p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-xs text-emerald-700">Present students</p>
                <p className="mt-1 text-xl font-bold text-emerald-800">{monthlyReport.totals.presentStudents}</p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs text-amber-700">Students with absences</p>
                <p className="mt-1 text-xl font-bold text-amber-800">{monthlyReport.totals.absentStudents}</p>
              </div>
              <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                <p className="text-xs text-red-700">Students at risk (&gt; {monthlyReport.riskThreshold} absences)</p>
                <p className="mt-1 text-xl font-bold text-red-800">{monthlyReport.totals.atRiskCount}</p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-xs text-emerald-700">Attendance rate</p>
                <p className="mt-1 text-xl font-bold text-emerald-800">{monthlyReport.totals.attendancePercentage}%</p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs text-amber-700">Attendance records</p>
                <p className="mt-1 text-xl font-bold text-amber-800">{monthlyReport.totals.totalAttendanceRecords}</p>
              </div>
            </div>
            <p className="mb-4 text-xs text-gray-500">
              Daily totals: {monthlyReport.totals.presentDays} present · {monthlyReport.totals.absentDays} absent · {monthlyReport.totals.excusedDays} excused.
            </p>

            <div className="mb-6 overflow-x-auto rounded-lg border border-gray-200">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase text-gray-600">
                  <tr>
                    <th className="px-3 py-3">Grade</th>
                    <th className="px-3 py-3">Registered</th>
                    <th className="px-3 py-3">Present students</th>
                    <th className="px-3 py-3">Absent students</th>
                    <th className="px-3 py-3">Attendance records</th>
                    <th className="px-3 py-3">Attendance rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {monthlyReport.gradeSummaries.map((summary) => (
                    <tr key={summary.grade}>
                      <td className="px-3 py-3 font-semibold">{summary.grade}</td>
                      <td className="px-3 py-3">{summary.totalRegisteredStudents}</td>
                      <td className="px-3 py-3">{summary.presentStudents}</td>
                      <td className="px-3 py-3">{summary.absentStudents}</td>
                      <td className="px-3 py-3">{summary.totalAttendanceRecords}</td>
                      <td className="px-3 py-3">{summary.attendancePercentage}%</td>
                    </tr>
                  ))}
                  {monthlyReport.gradeSummaries.length === 0 && (
                    <tr><td colSpan={6} className="px-3 py-6 text-center text-gray-500">No grade summaries for this period.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <section className="mb-6 overflow-hidden rounded-xl border border-red-200">
              <div className="flex flex-col gap-3 bg-red-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="font-bold text-red-900">Students at Risk</h3>
                  <p className="text-xs text-red-700">
                    More than {monthlyReport.riskThreshold} unique absent days in the selected month.
                  </p>
                </div>
                <input
                  type="search"
                  value={riskSearch}
                  onChange={(event) => setRiskSearch(event.target.value)}
                  placeholder="Search at-risk students"
                  aria-label="Search students at risk"
                  className="w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-sm sm:max-w-xs"
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="bg-white text-xs uppercase text-gray-600">
                    <tr>
                      <th className="px-3 py-3">Student ID</th>
                      <th className="px-3 py-3">Student Name</th>
                      <th className="px-3 py-3">Grade</th>
                      <th className="px-3 py-3">Class / Session</th>
                      <th className="px-3 py-3">Total Absences</th>
                      <th className="px-3 py-3">Attendance Rate</th>
                      <th className="px-3 py-3">Risk Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-red-100">
                    {searchedAtRiskStudents.map((student) => (
                      <tr
                        key={student.studentId}
                        role="link"
                        tabIndex={0}
                        aria-label={`Open ${student.name} student details`}
                        onClick={() => window.location.assign(`/hr/students/${student.studentId}`)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            window.location.assign(`/hr/students/${student.studentId}`);
                          }
                        }}
                        className="cursor-pointer bg-red-50/60 hover:bg-red-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-600"
                      >
                        <td className="px-3 py-3 font-semibold text-blue-700">{student.uniqueId}</td>
                        <td className="px-3 py-3">{student.name}</td>
                        <td className="px-3 py-3">{student.grade}</td>
                        <td className="px-3 py-3">{student.classSessionName || "—"}</td>
                        <td className="px-3 py-3 font-bold text-red-700">{student.absentDays}</td>
                        <td className="px-3 py-3">{student.attendanceRate}%</td>
                        <td className="px-3 py-3">
                          <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-800">Student at Risk</span>
                        </td>
                      </tr>
                    ))}
                    {searchedAtRiskStudents.length === 0 && (
                      <tr><td colSpan={7} className="px-3 py-6 text-center text-gray-500">No at-risk students match this search.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <div className="overflow-x-auto rounded-lg border border-gray-200">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase text-gray-600">
                  <tr>
                    <th className="px-3 py-3">Student</th>
                    <th className="px-3 py-3">Grade</th>
                    <th className="px-3 py-3">Class / Session</th>
                    <th className="px-3 py-3">Present</th>
                    <th className="px-3 py-3">Absent</th>
                    <th className="px-3 py-3">Attendance rate</th>
                    <th className="px-3 py-3">Payment</th>
                    <th className="px-3 py-3">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {monthlyReport.students.map((student) => (
                    <tr
                      key={student.studentId}
                      className={student.atRisk ? "bg-red-50/70" : "bg-white"}
                    >
                      <td className="px-3 py-3">
                        <Link href={`/hr/students/${student.studentId}`} className="font-semibold text-blue-700 hover:underline">
                          {student.name}
                        </Link>
                        <div className="text-xs text-gray-500">{student.uniqueId}</div>
                      </td>
                      <td className="px-3 py-3">{student.grade}</td>
                      <td className="px-3 py-3">{student.classSessionName || "—"}</td>
                      <td className="px-3 py-3">{student.presentDays}</td>
                      <td className="px-3 py-3">
                        <span className={student.atRisk ? "font-bold text-red-700" : "text-gray-700"}>
                          {student.absentDays}
                          {student.atRisk && <span className="ml-2 text-xs">At risk</span>}
                        </span>
                      </td>
                      <td className="px-3 py-3">{student.attendanceRate}%</td>
                      <td className="px-3 py-3">
                        <span className={student.paymentStatus === "Paid" ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"}>
                          {student.paymentStatus}
                        </span>
                      </td>
                      <td className="px-3 py-3">{student.paymentAmount || "—"}</td>
                    </tr>
                  ))}
                  {monthlyReport.students.length === 0 && (
                    <tr><td colSpan={8} className="px-3 py-8 text-center text-gray-500">No students found for {reportYear} EC.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-gray-500">
              Absences count unique recorded absent days in {monthlyReport.month}; duplicate records do not increase the count and excused days are excluded.
            </p>
          </>
        ) : null}
      </ReportSection>

      <ReportSection title="Exports & tools">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-white p-5 shadow-sm transition-shadow duration-300 hover:shadow-md sm:p-6">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="flex items-center gap-2 font-bold text-gray-900">
                  <GraduationCap className="h-5 w-5 text-blue-500" />
                  Staff registry
                </h3>
                <p className="mt-1 text-sm text-gray-600">
                  Master list of facilitator accounts you are allowed to see.
                </p>
              </div>
              <span className="inline-flex items-center rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-bold text-blue-700">
                {facilitators.length}
              </span>
            </div>
            <div className="mt-4 flex gap-2">
              <ExportButton
                label="Staff Excel"
                color="blue"
                onClick={() => exportToExcel(facilitators as unknown[], "All_Staff_Registry")}
                disabled={facilitators.length === 0}
              />
              <ExportButton
                label="PDF"
                color="gray"
                icon={<FileText className="h-4 w-4" />}
                onClick={() =>
                  exportToPDF({
                    data: facilitators as any[],
                    title: "HR - Staff Registry",
                    filename: "HR_Staff_Registry_PDF",
                    subtitle: `Total: ${facilitators.length} facilitator accounts`,
                  })
                }
                disabled={facilitators.length === 0}
              />
            </div>
          </div>
          <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-5 shadow-sm transition-shadow duration-300 hover:shadow-md sm:p-6">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="flex items-center gap-2 font-bold text-gray-900">
                  <Users className="h-5 w-5 text-emerald-500" />
                  Global students
                </h3>
                <p className="mt-1 text-sm text-gray-600">
                  {filteredStudents.length} records across years.
                </p>
              </div>
              <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                {filteredStudents.length}
              </span>
            </div>
            <div className="mt-4 flex gap-2">
              <ExportButton
                label="Students Excel"
                color="emerald"
                onClick={() => exportToExcel(filteredStudents as unknown[], "Global_Students_Registry")}
                disabled={filteredStudents.length === 0}
              />
              <ExportButton
                label="PDF"
                color="gray"
                icon={<FileText className="h-4 w-4" />}
                onClick={() =>
                  exportToPDF({
                    data: filteredStudents as any[],
                    title: "HR - Global Student Registry",
                    filename: "HR_Global_Students_PDF",
                    subtitle: `Total: ${filteredStudents.length} students`,
                  })
                }
                disabled={filteredStudents.length === 0}
              />
            </div>
          </div>
        </div>
      </ReportSection>
    </ReportPageLayout>
  );
}
