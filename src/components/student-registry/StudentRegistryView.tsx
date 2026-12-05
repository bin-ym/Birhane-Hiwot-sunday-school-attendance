"use client";

import { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import { Attendance, ClassSession, Student } from "@/lib/models";
import { getCurrentEthiopianYear } from "@/lib/utils";

export type StudentRegistryTheme = "indigo" | "sky" | "emerald" | "violet";

const THEME: Record<
  StudentRegistryTheme,
  {
    hero: string;
    badgeText: string;
    statCard: string;
    statLabel: string;
    filterFocus: string;
    spin: string;
    rowHover: string;
    pill: string;
    btn: string;
  }
> = {
  indigo: {
    hero: "from-slate-900 via-indigo-950 to-violet-900",
    badgeText: "text-indigo-200",
    statCard: "bg-white/10",
    statLabel: "text-indigo-200",
    filterFocus: "focus:border-indigo-400 focus:ring-indigo-100",
    spin: "border-indigo-600",
    rowHover: "hover:bg-indigo-50/40",
    pill: "border-indigo-100 bg-indigo-50 text-indigo-800",
    btn: "bg-indigo-600 hover:bg-indigo-700",
  },
  sky: {
    hero: "from-sky-950 via-blue-900 to-indigo-950",
    badgeText: "text-sky-200",
    statCard: "bg-white/10",
    statLabel: "text-sky-200",
    filterFocus: "focus:border-sky-400 focus:ring-sky-100",
    spin: "border-sky-500",
    rowHover: "hover:bg-sky-50/50",
    pill: "border-sky-200 bg-sky-50 text-sky-900",
    btn: "bg-sky-600 hover:bg-sky-700",
  },
  emerald: {
    hero: "from-emerald-950 via-teal-900 to-cyan-950",
    badgeText: "text-emerald-200",
    statCard: "bg-white/10",
    statLabel: "text-emerald-200",
    filterFocus: "focus:border-emerald-400 focus:ring-emerald-100",
    spin: "border-emerald-600",
    rowHover: "hover:bg-emerald-50/50",
    pill: "border-emerald-200 bg-emerald-50 text-emerald-900",
    btn: "bg-emerald-600 hover:bg-emerald-700",
  },
  violet: {
    hero: "from-violet-950 via-purple-900 to-indigo-950",
    badgeText: "text-violet-200",
    statCard: "bg-white/10",
    statLabel: "text-violet-200",
    filterFocus: "focus:border-violet-400 focus:ring-violet-100",
    spin: "border-violet-600",
    rowHover: "hover:bg-violet-50/40",
    pill: "border-violet-200 bg-violet-50 text-violet-900",
    btn: "bg-violet-600 hover:bg-violet-700",
  },
};

export type StudentRegistryViewProps = {
  students: Student[];
  loading: boolean;
  error: string | null;
  basePath: string;
  theme: StudentRegistryTheme;
  badge: string;
  title: string;
  description: string;
  /** Hide academic year filter (e.g. list is already current-year only). */
  hideYearFilter?: boolean;
  /** Default active academic year to select initially (determined dynamically) */
  defaultAcademicYear?: string;
  actionLabel?: string;
  showAddButton?: boolean;
  canAddStudent?: boolean;
  /** Optional delete handler. When provided, a delete button appears next to the action. */
  onDelete?: (studentId: string) => void;
  enableAdvancedFilters?: boolean;
};

type AdvancedFilters = {
  academicYear: string;
  grade: string;
  department: string;
  classSession: string;
  registrationStatus: string;
  attendanceStatus: string;
  studentStatus: string;
};

const EMPTY_ADVANCED_FILTERS: AdvancedFilters = {
  academicYear: "",
  grade: "",
  department: "",
  classSession: "",
  registrationStatus: "",
  attendanceStatus: "",
  studentStatus: "",
};

const PAGE_SIZE = 20;

const CHILDREN_GRADES = [
  "ቅድመ መደበኛ", "አንደኛ ክፍል", "ሁለተኛ ክፍል", "ሦስተኛ ክፍል", 
  "አራተኛ ክፍል", "አምስተኛ ክፍል", "ስድስተኛ ክፍል", "ሰባተኛ ክፍል ጥዋት"
];
const ADULT_GRADES = [
  "ሰባተኛ ክፍል ከሰዓት", "ስምንተኛ ክፍል", "ዘጠነኛ ክፍል", 
  "አስረኛ ክፍል", "አስራ አንደኛ ክፍል", "አስራ ሁለተኛ ክፍል"
];

export function StudentRegistryView({
  students,
  loading,
  error,
  basePath,
  theme,
  badge,
  title,
  description,
  hideYearFilter = false,
  defaultAcademicYear,
  actionLabel = "View",
  showAddButton = false,
  canAddStudent = true,
  onDelete,
  enableAdvancedFilters = false,
}: StudentRegistryViewProps) {
  const t = THEME[theme];
  const currentYear = getCurrentEthiopianYear();
  const effectiveYear = defaultAcademicYear || String(currentYear);

  const [searchTerm, setSearchTerm] = useState("");
  const [sexFilter, setSexFilter] = useState("");
  const [classificationFilter, setClassificationFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | "children" | "adults">("all");
  const [yearInitialized, setYearInitialized] = useState(false);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [draftFilters, setDraftFilters] = useState<AdvancedFilters>(EMPTY_ADVANCED_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<AdvancedFilters>(EMPTY_ADVANCED_FILTERS);
  const [page, setPage] = useState(1);
  const [classSessions, setClassSessions] = useState<ClassSession[]>([]);
  const [latestAttendanceStatus, setLatestAttendanceStatus] = useState<Record<string, string>>({});
  const [filterDataError, setFilterDataError] = useState<string | null>(null);

  const yearOptions = useMemo(() => {
    const ys = [...new Set(students.map((s) => String(s.Academic_Year)))].sort(
      (a, b) => String(b).localeCompare(String(a)),
    );
    return ys;
  }, [students]);

  useEffect(() => {
    if (yearInitialized || hideYearFilter || yearOptions.length === 0) return;
    const selectedYear =
      defaultAcademicYear ||
      yearOptions.find((year) => year === String(currentYear)) ||
      yearOptions[0];
    const initialFilters = { ...EMPTY_ADVANCED_FILTERS, academicYear: selectedYear };
    setDraftFilters(initialFilters);
    setAppliedFilters(initialFilters);
    setYearInitialized(true);
  }, [defaultAcademicYear, hideYearFilter, yearInitialized, yearOptions, currentYear]);

  useEffect(() => {
    if (!enableAdvancedFilters || !students.length) return;
    let active = true;
    Promise.all([
      fetch("/api/v1/class-sessions?activeOnly=false").then(async (res) => {
        if (!res.ok) throw new Error("Failed to load class/session filter options");
        return res.json() as Promise<ClassSession[]>;
      }),
      fetch("/api/v1/attendance?limit=10000").then(async (res) => {
        if (!res.ok) throw new Error("Failed to load attendance filter options");
        return res.json() as Promise<Attendance[]>;
      }),
    ])
      .then(([sessions, attendance]) => {
        if (!active) return;
        setClassSessions(Array.isArray(sessions) ? sessions : []);
        const latest: Record<string, string> = {};
        for (const record of Array.isArray(attendance) ? attendance : []) {
          if (latest[record.studentId]) continue;
          latest[record.studentId] = record.present
            ? "present"
            : record.hasPermission
              ? "permission"
              : "absent";
        }
        setLatestAttendanceStatus(latest);
        setFilterDataError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setFilterDataError(
          err instanceof Error ? err.message : "Failed to load advanced filter options",
        );
      });
    return () => {
      active = false;
    };
  }, [enableAdvancedFilters, students.length]);

  const gradeOptions = useMemo(() => {
    return [...new Set(students.map((s) => s.Grade))].sort();
  }, [students]);

  const sexOptions = useMemo(() => {
    return [...new Set(students.map((s) => s.Sex))].sort();
  }, [students]);

  const sessionById = useMemo(
    () => new Map(classSessions.map((session) => [String(session._id), session])),
    [classSessions],
  );
  const departmentOptions = useMemo(
    () => [...new Set(classSessions.map((session) => String(session.department || "Education")))].sort(),
    [classSessions],
  );
  const classSessionOptions = useMemo(
    () => [...new Set(classSessions.map((session) => String(session.nameAmharic || session.name)))].sort(),
    [classSessions],
  );
  const registrationStatusOptions = useMemo(
    () => [...new Set(students.map((student) => student.importStatus || "registered"))].sort(),
    [students],
  );
  const studentStatusOptions = useMemo(
    () => [...new Set(students.map((student) => student.status || "active"))].sort(),
    [students],
  );

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return students.filter((s) => {
      if (
        !hideYearFilter &&
        appliedFilters.academicYear &&
        String(s.Academic_Year) !== appliedFilters.academicYear
      )
        return false;
      if (appliedFilters.grade && s.Grade !== appliedFilters.grade) return false;
      const session = sessionById.get(String(s.classSessionId || ""));
      if (
        appliedFilters.department &&
        String(session?.department || "Education") !== appliedFilters.department
      ) return false;
      if (
        appliedFilters.classSession &&
        String(session?.nameAmharic || session?.name || s.classSessionName || "") !==
          appliedFilters.classSession
      ) return false;
      if (
        appliedFilters.registrationStatus &&
        (s.importStatus || "registered") !== appliedFilters.registrationStatus
      ) return false;
      if (
        appliedFilters.studentStatus &&
        (s.status || "active") !== appliedFilters.studentStatus
      ) return false;
      if (
        appliedFilters.attendanceStatus &&
        (latestAttendanceStatus[s._id.toString()] || "no-record") !==
          appliedFilters.attendanceStatus
      ) return false;
      if (sexFilter && s.Sex !== sexFilter) return false;
      if (
        classificationFilter &&
        (s.Classification || "Regular") !== classificationFilter
      )
        return false;
      if (categoryFilter === "children" && !CHILDREN_GRADES.includes(s.Grade)) return false;
      if (categoryFilter === "adults" && !ADULT_GRADES.includes(s.Grade)) return false;
      if (!q) return true;
      return (
        (s.Unique_ID || "").toLowerCase().includes(q) ||
        (s.First_Name || "").toLowerCase().includes(q) ||
        (s.Father_Name || "").toLowerCase().includes(q) ||
        (s.Grade || "").toLowerCase().includes(q)
      );
    });
  }, [
    students,
    searchTerm,
    sexFilter,
    appliedFilters,
    classificationFilter,
    categoryFilter,
    hideYearFilter,
    sessionById,
    latestAttendanceStatus,
  ]);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, sexFilter, classificationFilter, categoryFilter, appliedFilters]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pagedStudents = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const thisYearCount = students.filter(
    (s) => String(s.Academic_Year) === String(effectiveYear),
  ).length;

  const updateDraftFilter = (key: keyof AdvancedFilters, value: string) => {
    setDraftFilters((current) => ({ ...current, [key]: value }));
  };

  const applyAdvancedFilters = () => {
    setAppliedFilters(draftFilters);
    setPage(1);
  };

  const resetAdvancedFilters = () => {
    setDraftFilters(EMPTY_ADVANCED_FILTERS);
    setAppliedFilters(EMPTY_ADVANCED_FILTERS);
    setPage(1);
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 pb-16 sm:space-y-8 sm:px-6 lg:px-8">
      <div
        className={`overflow-hidden rounded-2xl bg-gradient-to-br p-6 text-white shadow-xl sm:rounded-3xl sm:p-8 lg:p-10 ${t.hero}`}
      >
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p
              className={`text-[10px] font-bold uppercase tracking-[0.2em] sm:text-xs ${t.badgeText}`}
            >
              {badge}
            </p>
            <h1 className="mt-2 text-2xl font-black sm:text-3xl lg:text-4xl">
              {title}
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/85 sm:text-base">
              {description}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
            {showAddButton &&
              (canAddStudent ? (
                <Link
                  href={`${basePath}/new`}
                  className={`col-span-2 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white shadow-lg transition sm:col-span-1 sm:rounded-2xl sm:px-5 sm:py-3 ${t.btn}`}
                >
                  <svg
                    className="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 4v16m8-8H4"
                    />
                  </svg>
                  Add Student
                </Link>
              ) : (
                <span
                  className="col-span-2 inline-flex cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-bold text-white/60 sm:col-span-1 sm:rounded-2xl sm:px-5 sm:py-3"
                  title="Contact HR to enable Add Student permission"
                >
                  <svg
                    className="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 4v16m8-8H4"
                    />
                  </svg>
                  Add Student
                </span>
              ))}
            <div
              className={`rounded-xl px-3 py-2.5 text-center backdrop-blur sm:min-w-[100px] sm:rounded-2xl sm:px-4 sm:py-3 ${t.statCard}`}
            >
              <div className="text-xl font-black sm:text-2xl">
                {loading ? "…" : students.length}
              </div>
              <div
                className={`text-[9px] font-semibold uppercase tracking-wide sm:text-[10px] ${t.statLabel}`}
              >
                In list
              </div>
            </div>
            {!hideYearFilter && (
              <div
                className={`rounded-xl px-3 py-2.5 text-center backdrop-blur sm:min-w-[100px] sm:rounded-2xl sm:px-4 sm:py-3 ${t.statCard}`}
              >
                <div className="text-xl font-black sm:text-2xl">
                  {loading ? "…" : thisYearCount}
                </div>
                <div
                  className={`text-[9px] font-semibold uppercase tracking-wide sm:text-[10px] ${t.statLabel}`}
                >
                  {effectiveYear} EC
                </div>
              </div>
            )}
            <div
              className={`col-span-2 rounded-xl px-3 py-2.5 text-center backdrop-blur sm:col-span-1 sm:min-w-[100px] sm:rounded-2xl sm:px-4 sm:py-3 ${t.statCard}`}
            >
              <div className="text-xl font-black sm:text-2xl">
                {loading ? "…" : filtered.length}
              </div>
              <div
                className={`text-[9px] font-semibold uppercase tracking-wide sm:text-[10px] ${t.statLabel}`}
              >
                Matching
              </div>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:rounded-3xl sm:p-6 lg:p-8">
        <div className="mb-5 border-b border-gray-100 pb-5">
          <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-gray-500">
            የተማሪዎች ዓይነት (Student Classification)
          </h2>
          <div className="flex flex-wrap gap-2">
            {[
              { value: "", label: "ሁሉም (All Students)", desc: null },
              { value: "Regular", label: "መደበኛ (Regular)", desc: "እሁድ እሁድ" },
              {
                value: "Extension",
                label: "ርቀት (Extension)",
                desc: "የወሩ 1ኛ እሁድ",
              },
              {
                value: "SignLanguage",
                label: "ምልክት (Sign Language)",
                desc: "ምልክት ቋንቋ",
              },
              { value: "Summer", label: "ክረምት (Summer Class)", desc: "ክረምት" },
              { value: "begena", label: "በገና (BeGena)", desc: "6 months" },
            ].map((tab) => {
              const active = classificationFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setClassificationFilter(tab.value)}
                  className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition-all shadow-sm ${
                    active
                      ? "bg-slate-900 text-white ring-2 ring-slate-900 shadow-md scale-[1.02]"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200 hover:text-gray-900"
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.desc && (
                    <span
                      className={`text-[10px] font-normal px-1.5 py-0.5 rounded ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-gray-200 text-gray-600"
                      }`}
                    >
                      {tab.desc}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mb-5 border-b border-gray-100 pb-5">
          <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-gray-500">
            እድሜ / ክፍሎች (Age / Grades Category)
          </h2>
          <div className="flex flex-wrap gap-2">
            {[
              { value: "all", label: "ሁሉም (All Students)" },
              { value: "children", label: "ህጻናት (ከቅድመ መደበኛ - ሰባተኛ ጠዋት)" },
              { value: "adults", label: "አዋቂ (ከ7ኛ ከሰዓት - 12ኛ)" },
            ].map((tab) => {
              const active = categoryFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setCategoryFilter(tab.value as any)}
                  className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition-all shadow-sm ${
                    active
                      ? "bg-blue-600 text-white ring-2 ring-blue-600 shadow-md scale-[1.02]"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200 hover:text-gray-900"
                  }`}
                >
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-gray-400">
          Filters
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
          <input
            type="search"
            placeholder="Search ID, name, grade…"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className={`w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm outline-none ring-2 ring-transparent transition sm:px-4 sm:py-3 ${t.filterFocus}`}
          />
          {!hideYearFilter && !enableAdvancedFilters && (
            <select
              value={appliedFilters.academicYear}
              onChange={(e) => {
                const next = { ...appliedFilters, academicYear: e.target.value };
                setDraftFilters(next);
                setAppliedFilters(next);
              }}
              className={`w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none sm:px-4 sm:py-3 ${t.filterFocus}`}
            >
              <option value="">All academic years</option>
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}
          {!enableAdvancedFilters && (
            <select
              value={appliedFilters.grade}
              onChange={(e) => {
                const next = { ...appliedFilters, grade: e.target.value };
                setDraftFilters(next);
                setAppliedFilters(next);
              }}
              className={`w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none sm:px-4 sm:py-3 ${t.filterFocus}`}
            >
              <option value="">All grades</option>
              {gradeOptions.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          )}
          <select
            value={sexFilter}
            onChange={(e) => setSexFilter(e.target.value)}
            className={`w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none sm:px-4 sm:py-3 ${t.filterFocus}`}
          >
            <option value="">All</option>
            {sexOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {enableAdvancedFilters && (
          <div className="mt-4 border-t border-gray-100 pt-4">
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((current) => !current)}
              aria-expanded={showAdvancedFilters}
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-bold text-indigo-800 hover:bg-indigo-100"
            >
              {showAdvancedFilters ? "Hide Advanced Filters" : "Advanced Filters"}
              <span className="rounded-full bg-indigo-200 px-2 py-0.5 text-xs">
                {Object.values(appliedFilters).filter(Boolean).length}
              </span>
            </button>
            {filterDataError && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                {filterDataError}
              </p>
            )}
            {showAdvancedFilters && (
              <div className="mt-4 space-y-4 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {!hideYearFilter && (
                    <label className="space-y-1 text-xs font-semibold text-gray-700">
                      Academic Year
                      <select
                        value={draftFilters.academicYear}
                        onChange={(event) => updateDraftFilter("academicYear", event.target.value)}
                        className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm"
                      >
                        <option value="">All academic years</option>
                        {yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
                      </select>
                    </label>
                  )}
                  <label className="space-y-1 text-xs font-semibold text-gray-700">
                    Grade
                    <select
                      value={draftFilters.grade}
                      onChange={(event) => updateDraftFilter("grade", event.target.value)}
                      className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm"
                    >
                      <option value="">All grades</option>
                      {gradeOptions.map((grade) => <option key={grade} value={grade}>{grade}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs font-semibold text-gray-700">
                    Department
                    <select
                      value={draftFilters.department}
                      onChange={(event) => updateDraftFilter("department", event.target.value)}
                      className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm"
                    >
                      <option value="">All departments</option>
                      {departmentOptions.map((department) => <option key={department} value={department}>{department}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs font-semibold text-gray-700">
                    Class / Session
                    <select
                      value={draftFilters.classSession}
                      onChange={(event) => updateDraftFilter("classSession", event.target.value)}
                      className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm"
                    >
                      <option value="">All classes / sessions</option>
                      {classSessionOptions.map((session) => <option key={session} value={session}>{session}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs font-semibold text-gray-700">
                    Registration Status
                    <select
                      value={draftFilters.registrationStatus}
                      onChange={(event) => updateDraftFilter("registrationStatus", event.target.value)}
                      className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm"
                    >
                      <option value="">All registration statuses</option>
                      {registrationStatusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs font-semibold text-gray-700">
                    Attendance Status
                    <select
                      value={draftFilters.attendanceStatus}
                      onChange={(event) => updateDraftFilter("attendanceStatus", event.target.value)}
                      className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm"
                    >
                      <option value="">All attendance statuses</option>
                      <option value="present">Present</option>
                      <option value="absent">Absent</option>
                      <option value="permission">Excused</option>
                      <option value="no-record">No record</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-xs font-semibold text-gray-700">
                    Student Status
                    <select
                      value={draftFilters.studentStatus}
                      onChange={(event) => updateDraftFilter("studentStatus", event.target.value)}
                      className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm"
                    >
                      <option value="">All student statuses</option>
                      {studentStatusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
                    </select>
                  </label>
                </div>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={resetAdvancedFilters}
                    className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Reset Filters
                  </button>
                  <button
                    type="button"
                    onClick={applyAdvancedFilters}
                    className={`rounded-xl px-4 py-2.5 text-sm font-bold text-white ${t.btn}`}
                  >
                    Apply Filters
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm sm:rounded-3xl">
        <div className="border-b border-gray-100 bg-gray-50/80 px-4 py-3 sm:px-6 sm:py-4 flex justify-between items-center">
          <h2 className="text-base font-bold text-gray-900 sm:text-lg">
            Students
            <span className="ml-2 font-normal text-gray-500">
              ({filtered.length} shown)
            </span>
          </h2>
          {showAddButton && canAddStudent && (
            <Link
              href={`${basePath}/new`}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-white shadow-sm transition sm:rounded-xl sm:px-4 sm:text-sm ${t.btn}`}
            >
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 4v16m8-8H4"
                />
              </svg>
              Add Student
            </Link>
          )}
        </div>

        {loading ? (
          <div className="flex justify-center py-16 sm:py-20">
            <div
              className={`h-10 w-10 animate-spin rounded-full border-2 border-t-transparent sm:h-12 sm:w-12 ${t.spin}`}
            />
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-4 py-12 text-center text-sm text-gray-500 sm:py-16">
            No students match these filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-white">
                  <th className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-400 sm:px-5 sm:py-3 sm:text-xs">
                    Unique ID
                  </th>
                  <th className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-400 sm:px-5 sm:py-3 sm:text-xs">
                    Name
                  </th>
                  <th className="hidden px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-400 sm:table-cell sm:px-5 sm:py-3 sm:text-xs">
                    Grade
                  </th>
                  <th className="hidden px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-400 md:table-cell sm:px-5 sm:py-3 sm:text-xs">
                    Type
                  </th>
                  {!hideYearFilter && (
                    <th className="hidden px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-400 md:table-cell sm:px-5 sm:py-3 sm:text-xs">
                      Year
                    </th>
                  )}
                  <th className="hidden px-3 py-2.5 text-[10px] font-bold uppercase tracking-wider text-gray-400 lg:table-cell sm:px-5 sm:py-3 sm:text-xs">
                    Sex
                  </th>
                  <th className="px-3 py-2.5 text-right text-[10px] font-bold uppercase tracking-wider text-gray-400 sm:px-5 sm:py-3 sm:text-xs">
                    {actionLabel}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {pagedStudents.map((s) => {
                  const classification = s.Classification || "Regular";
                  const classBadge: Record<
                    string,
                    { label: string; bg: string }
                  > = {
                    Regular: {
                      label: "መደበኛ",
                      bg: "bg-blue-50 text-blue-700 border-blue-200",
                    },
                    Extension: {
                      label: "ርቀት",
                      bg: "bg-amber-50 text-amber-800 border-amber-200",
                    },
                    SignLanguage: {
                      label: "ምልክት",
                      bg: "bg-purple-50 text-purple-700 border-purple-200",
                    },
                    Summer: {
                      label: "ክረምት",
                      bg: "bg-emerald-50 text-emerald-800 border-emerald-200",
                    },
                  };
                  const badgeInfo =
                    classBadge[classification] || classBadge.Regular;

                  return (
                    <tr key={s._id.toString()} className={t.rowHover}>
                      <td className="px-3 py-2.5 sm:px-5 sm:py-3">
                        <span
                          className={`inline-block max-w-[8rem] truncate rounded-lg border px-2 py-1 font-mono text-[10px] font-bold sm:max-w-none sm:px-2.5 sm:text-xs ${t.pill}`}
                        >
                          {s.Unique_ID || "—"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-xs font-semibold text-gray-900 sm:px-5 sm:py-3 sm:text-sm">
                        {s.First_Name} {s.Father_Name}
                        <span className="mt-0.5 block text-[10px] font-normal text-gray-500 sm:hidden">
                          {s.Grade} · {badgeInfo.label}
                          {!hideYearFilter && ` · ${s.Academic_Year}`} · {s.Sex}
                        </span>
                      </td>
                      <td className="hidden px-3 py-2.5 text-gray-700 sm:table-cell sm:px-5 sm:py-3">
                        {s.Grade}
                      </td>
                      <td className="hidden px-3 py-2.5 md:table-cell sm:px-5 sm:py-3">
                        <span
                          className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${badgeInfo.bg}`}
                        >
                          {badgeInfo.label}
                        </span>
                      </td>
                      {!hideYearFilter && (
                        <td className="hidden px-3 py-2.5 text-gray-600 md:table-cell sm:px-5 sm:py-3">
                          {s.Academic_Year}
                        </td>
                      )}
                      <td className="hidden px-3 py-2.5 text-gray-600 lg:table-cell sm:px-5 sm:py-3">
                        {s.Sex}
                      </td>
                      <td className="px-3 py-2.5 text-right sm:px-5 sm:py-3">
                        <div className="flex items-center justify-end gap-2">
                          <Link
                            href={`${basePath}/${s._id.toString()}`}
                            className={`inline-flex rounded-lg px-3 py-1.5 text-[10px] font-bold text-white shadow-sm transition sm:rounded-xl sm:px-4 sm:py-2 sm:text-xs ${t.btn}`}
                          >
                            {actionLabel}
                          </Link>
                          {onDelete && (
                            <button
                              type="button"
                              onClick={() => {
                                if (
                                  confirm(
                                    "Are you sure you want to delete this student? This action cannot be undone.",
                                  )
                                ) {
                                  onDelete(s._id.toString());
                                }
                              }}
                              className="inline-flex rounded-lg border border-red-200 bg-white px-3 py-1.5 text-[10px] font-bold text-red-600 shadow-sm transition hover:bg-red-50 hover:border-red-300 sm:rounded-xl sm:px-4 sm:py-2 sm:text-xs"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loading && filtered.length > 0 && (
          <div className="flex flex-col gap-3 border-t border-gray-100 px-4 py-3 text-sm text-gray-600 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <span>
              Showing {(page - 1) * PAGE_SIZE + 1}–
              {Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className="rounded-lg border border-gray-300 px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <span className="font-semibold">
                Page {page} of {pageCount}
              </span>
              <button
                type="button"
                disabled={page >= pageCount}
                onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
                className="rounded-lg border border-gray-300 px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
