"use client";

import { useEffect, useMemo, useState } from "react";
import { toast, Toaster } from "react-hot-toast";
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  XCircle,
} from "lucide-react";
import {
  CLASSIFICATION_GRADE_OPTIONS,
  GRADES,
  STUDENT_CLASSIFICATIONS,
  StudentClassification,
} from "@/lib/constants";
import { getCurrentEthiopianYear } from "@/lib/utils";
import { ScheduleSession, ScheduleStatus } from "@/lib/models";
import { EthiopianDatePicker } from "@/components/calendar/EthiopianDatePicker";

interface EnrichedSchedule extends Omit<ScheduleSession, "_id"> {
  _id: string;
  enrolledStudentsCount: number;
}

const SEMESTERS = [
  "Semester 1 (መጀመሪያው መንፈቅ ዓመት)",
  "Semester 2 (ሁለተኛው መንፈቅ ዓመት)",
  "Summer (የክረምት)",
];

const STATUS_META: Record<
  ScheduleStatus,
  { label: string; short: string; icon: typeof Clock; badge: string; dot: string }
> = {
  scheduled: {
    label: "Has class (ትምህርት አለ)",
    short: "Has class",
    icon: CheckCircle,
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dot: "bg-emerald-500",
  },
  completed: {
    label: "Completed (ተጠናቋል)",
    short: "Completed",
    icon: CheckCircle,
    badge: "bg-blue-50 text-blue-700 border-blue-200",
    dot: "bg-blue-500",
  },
  cancelled: {
    label: "No class (ትምህርት የለም)",
    short: "No class",
    icon: XCircle,
    badge: "bg-red-50 text-red-700 border-red-200",
    dot: "bg-red-500",
  },
  unscheduled: {
    label: "Unscheduled",
    short: "Unscheduled",
    icon: Clock,
    badge: "bg-gray-100 text-gray-600 border-gray-200",
    dot: "bg-gray-400",
  },
};

function gradeOptionsFor(classification: string) {
  if (classification === "All") {
    return GRADES.map((value) => ({ value, label: value }));
  }
  const key = classification as StudentClassification;
  return (CLASSIFICATION_GRADE_OPTIONS[key] || []).map((g) => ({
    value: g.value,
    label: g.label || g.value,
  }));
}

function newSessionDefaults(year: number) {
  return {
    academicYear: String(year),
    semester: SEMESTERS[0],
    department: "Sunday School",
  };
}

export default function SuperAdminSchedulePage() {
  const currentYear = getCurrentEthiopianYear();

  const [schedules, setSchedules] = useState<EnrichedSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters
  const [yearFilter, setYearFilter] = useState(String(currentYear));
  const [classificationFilter, setClassificationFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  // "Mark a class day" quick action
  const [declareDate, setDeclareDate] = useState(new Date().toISOString().slice(0, 10));
  const [declareClassification, setDeclareClassification] = useState("All");
  const [declareGrade, setDeclareGrade] = useState("All");
  const [declareStatus, setDeclareStatus] = useState<"scheduled" | "cancelled">("scheduled");
  const [declareNote, setDeclareNote] = useState("");
  const [declaring, setDeclaring] = useState(false);

  // Create / edit modal
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<EnrichedSchedule | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [formYear, setFormYear] = useState(String(currentYear));
  const [formSemester, setFormSemester] = useState(SEMESTERS[0]);
  const [formDepartment, setFormDepartment] = useState("Sunday School");
  const [formDate, setFormDate] = useState(new Date().toISOString().slice(0, 10));
  const [formClassification, setFormClassification] = useState("All");
  const [formGrade, setFormGrade] = useState(GRADES[0]);
  const [formStartTime, setFormStartTime] = useState("08:30");
  const [formEndTime, setFormEndTime] = useState("11:30");
  const [formStatus, setFormStatus] = useState<ScheduleStatus>("scheduled");
  const [formTopic, setFormTopic] = useState("");
  const [formTeacherId, setFormTeacherId] = useState("");
  const [formTeacherName, setFormTeacherName] = useState("");
  const [formSundayName, setFormSundayName] = useState("");
  const [formSection, setFormSection] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [teachers, setTeachers] = useState<
    Array<{ _id: string; name: string; email: string; grade?: string }>
  >([]);

  // Delete confirmation
  const [deletingSchedule, setDeletingSchedule] = useState<EnrichedSchedule | null>(null);

  useEffect(() => {
    fetch("/api/v1/teachers")
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setTeachers(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  const fetchSchedules = async () => {
    setRefreshing(true);
    try {
      const params = new URLSearchParams();
      params.set("academicYear", yearFilter);
      if (classificationFilter) params.set("classification", classificationFilter);
      if (statusFilter) params.set("status", statusFilter);

      const res = await fetch(`/api/v1/schedules?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to fetch schedules");
      const data = await res.json();
      setSchedules(data.schedules || []);
    } catch {
      toast.error("Failed to load the class schedule");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchSchedules();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yearFilter, classificationFilter, statusFilter]);

  const declareGradeOptions = useMemo(
    () => gradeOptionsFor(declareClassification),
    [declareClassification],
  );

  const formGradeOptions = useMemo(
    () => gradeOptionsFor(formClassification),
    [formClassification],
  );

  const handleDeclareClassificationChange = (value: string) => {
    setDeclareClassification(value);
    setDeclareGrade("All");
  };

  const handleFormClassificationChange = (value: string) => {
    setFormClassification(value);
    const options = gradeOptionsFor(value);
    setFormGrade(options[0]?.value || GRADES[0]);
  };

  const handleDeclare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!declareDate) {
      toast.error("Please choose a date");
      return;
    }
    setDeclaring(true);
    try {
      const isAllGrades = declareGrade === "All";
      const payload = {
        academicYear: String(currentYear),
        semester: SEMESTERS[0],
        department: "Sunday School",
        classification: declareClassification,
        grade: isAllGrades ? "All" : declareGrade,
        // Upsert semantics: never block a day-status change on a conflict check.
        declareAllGrades: true,
        date: declareDate,
        status: declareStatus,
        notes: declareNote.trim() || undefined,
        topic: declareStatus === "cancelled" ? "No Class Scheduled" : undefined,
      };

      const res = await fetch("/api/v1/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update the class day");

      const scope = isAllGrades ? `all ${declareClassification} grades` : declareGrade;
      toast.success(
        declareStatus === "scheduled"
          ? `Marked class active for ${scope}`
          : `Marked no class for ${scope}`,
      );
      setDeclareNote("");
      await fetchSchedules();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update the class day");
    } finally {
      setDeclaring(false);
    }
  };

  const openCreateModal = () => {
    const defaults = newSessionDefaults(currentYear);
    setEditingSchedule(null);
    setFormYear(defaults.academicYear);
    setFormSemester(defaults.semester);
    setFormDepartment(defaults.department);
    setFormDate(declareDate || new Date().toISOString().slice(0, 10));
    setFormClassification("All");
    setFormGrade(GRADES[0]);
    setFormStartTime("08:30");
    setFormEndTime("11:30");
    setFormStatus("scheduled");
    setFormTopic("");
    setFormTeacherId("");
    setFormTeacherName("");
    setFormSundayName("");
    setFormSection("");
    setFormNotes("");
    setShowAdvanced(false);
    setIsFormOpen(true);
  };

  const openEditModal = (sch: EnrichedSchedule) => {
    setEditingSchedule(sch);
    setFormYear(String(sch.academicYear));
    setFormSemester(sch.semester || SEMESTERS[0]);
    setFormDepartment(sch.department || "Sunday School");
    setFormDate(sch.date);
    setFormClassification(sch.classification || "All");
    setFormGrade(sch.grade);
    setFormStartTime(sch.startTime);
    setFormEndTime(sch.endTime);
    setFormStatus(sch.status);
    setFormTopic(sch.topic || "");
    setFormTeacherId(sch.assignedTeacherId || (sch.teacherIds && sch.teacherIds[0]) || "");
    setFormTeacherName(sch.assignedTeacherName || "");
    setFormSundayName(sch.sundayName || "");
    setFormSection(sch.section || "");
    setFormNotes(sch.notes || "");
    setShowAdvanced(
      Boolean(sch.topic || sch.assignedTeacherName || sch.sundayName || sch.section || sch.notes),
    );
    setIsFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const isEditing = Boolean(editingSchedule);
      const matchedTeacher = teachers.find((t) => t._id === formTeacherId);
      const resolvedTeacherName =
        formTeacherName.trim() || matchedTeacher?.name || undefined;

      const payload: Record<string, unknown> = {
        academicYear: formYear,
        semester: formSemester,
        department: formDepartment,
        classification: formClassification,
        grade: formGrade,
        section: formSection.trim() || undefined,
        date: formDate,
        sundayName: formSundayName.trim() || undefined,
        startTime: formStartTime,
        endTime: formEndTime,
        status: formStatus,
        topic: formTopic.trim() || undefined,
        assignedTeacherId: formTeacherId || undefined,
        assignedTeacherName: resolvedTeacherName,
        teacherIds: formTeacherId ? [formTeacherId] : undefined,
        primaryTeacherId: formTeacherId || undefined,
        notes: formNotes.trim() || undefined,
      };
      if (isEditing) payload.id = editingSchedule!._id;

      const res = await fetch("/api/v1/schedules", {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save the session");

      toast.success(isEditing ? "Session updated" : "Session added");
      setIsFormOpen(false);
      setEditingSchedule(null);
      await fetchSchedules();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save the session");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (sch: EnrichedSchedule) => {
    const nextStatus: ScheduleStatus = sch.status === "cancelled" ? "scheduled" : "cancelled";
    try {
      const res = await fetch("/api/v1/schedules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: sch._id, status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update status");
      toast.success(
        nextStatus === "cancelled"
          ? `${sch.grade} marked as no class`
          : `${sch.grade} marked as has class`,
      );
      await fetchSchedules();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update status");
    }
  };

  const handleDelete = async () => {
    if (!deletingSchedule) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/schedules", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: deletingSchedule._id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete the session");
      toast.success("Session deleted");
      setDeletingSchedule(null);
      await fetchSchedules();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete the session");
    } finally {
      setSubmitting(false);
    }
  };

  const filteredSchedules = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return schedules;
    return schedules.filter((s) => {
      return (
        s.grade.toLowerCase().includes(term) ||
        s.date.includes(term) ||
        (s.topic || "").toLowerCase().includes(term) ||
        (s.assignedTeacherName || "").toLowerCase().includes(term) ||
        (s.sundayName || "").toLowerCase().includes(term)
      );
    });
  }, [schedules, searchTerm]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, EnrichedSchedule[]>();
    for (const session of filteredSchedules) {
      const list = groups.get(session.date) || [];
      list.push(session);
      groups.set(session.date, list);
    }
    return Array.from(groups.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, sessions]) => ({ date, sessions }));
  }, [filteredSchedules]);

  const totals = useMemo(() => {
    return {
      all: schedules.length,
      active: schedules.filter((s) => s.status === "scheduled").length,
      noClass: schedules.filter((s) => s.status === "cancelled").length,
    };
  }, [schedules]);

  return (
    <div className="container-responsive py-6 space-y-6">
      <Toaster position="top-right" />

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <CalendarDays className="h-7 w-7 text-indigo-600" />
            <h1 className="text-2xl font-black text-gray-900 tracking-tight">Class Schedule</h1>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Mark class days and manage Sunday sessions in one place.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="px-3 py-2 text-xs font-semibold border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {[currentYear, currentYear - 1, currentYear - 2].map((y) => (
              <option key={y} value={String(y)}>
                {y} E.C.
              </option>
            ))}
          </select>
          <button
            onClick={() => fetchSchedules()}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 shadow-sm transition-all disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md shadow-indigo-600/20 active:scale-95 transition-all"
          >
            <Plus className="h-4 w-4" />
            Add Session
          </button>
        </div>
      </div>

      {/* Quick action: mark a whole class day */}
      <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50/70 via-white to-blue-50/40 p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-indigo-100">
          <div>
            <h2 className="text-base font-bold text-gray-900">Mark a class day</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Set the whole day as &ldquo;has class&rdquo; or &ldquo;no class&rdquo; for a classification.
            </p>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-white text-indigo-700 border border-indigo-100">
            <Users className="h-3.5 w-3.5" />
            {totals.all} sessions this year
          </span>
        </div>

        <form onSubmit={handleDeclare} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase mb-1">Date</label>
              <EthiopianDatePicker
                value={declareDate}
                onChange={(val) => setDeclareDate(val)}
                defaultEthiopianYear={currentYear}
                placeholder="Choose a date"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                Classification
              </label>
              <select
                value={declareClassification}
                onChange={(e) => handleDeclareClassificationChange(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold border border-gray-200 rounded-xl bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              >
                <option value="All">All classifications</option>
                {STUDENT_CLASSIFICATIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase mb-1">
                Grade scope
              </label>
              <select
                value={declareGrade}
                onChange={(e) => setDeclareGrade(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold border border-gray-200 rounded-xl bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              >
                <option value="All">All grades</option>
                {declareGradeOptions.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase mb-1">Status</label>
              <div className="flex rounded-xl border border-gray-200 p-0.5 bg-gray-100 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setDeclareStatus("scheduled")}
                  className={`flex-1 py-1.5 rounded-lg flex items-center justify-center gap-1 transition ${
                    declareStatus === "scheduled"
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                  Has class
                </button>
                <button
                  type="button"
                  onClick={() => setDeclareStatus("cancelled")}
                  className={`flex-1 py-1.5 rounded-lg flex items-center justify-center gap-1 transition ${
                    declareStatus === "cancelled"
                      ? "bg-red-600 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  No class
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              value={declareNote}
              onChange={(e) => setDeclareNote(e.target.value)}
              placeholder="Optional reason (holiday, feast, break...)"
              className="flex-1 px-3 py-2 text-xs border border-gray-200 rounded-xl bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={declaring}
              className={`inline-flex items-center justify-center gap-2 px-5 py-2 text-xs font-bold text-white rounded-xl shadow-md transition disabled:opacity-50 ${
                declareStatus === "scheduled"
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : "bg-red-600 hover:bg-red-700"
              }`}
            >
              {declaring
                ? "Applying..."
                : declareStatus === "scheduled"
                  ? "Mark day as has class"
                  : "Mark day as no class"}
            </button>
          </div>
        </form>
      </div>

      {/* Summary + filters */}
      <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-gray-600">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-50 border border-gray-200">
            <CalendarDays className="h-3.5 w-3.5 text-gray-400" />
            {totals.all} total
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
            <CheckCircle className="h-3.5 w-3.5" />
            {totals.active} has class
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-red-700">
            <XCircle className="h-3.5 w-3.5" />
            {totals.noClass} no class
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search grade, date, teacher..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-3 py-2 text-xs border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>
          <select
            value={classificationFilter}
            onChange={(e) => setClassificationFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-gray-200 rounded-xl bg-white font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">All classifications</option>
            {STUDENT_CLASSIFICATIONS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-gray-200 rounded-xl bg-white font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">All statuses</option>
            <option value="scheduled">Has class</option>
            <option value="completed">Completed</option>
            <option value="cancelled">No class</option>
          </select>
        </div>
      </div>

      {/* Sessions grouped by date */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm py-16 text-center text-sm text-gray-500">
          Loading class schedule...
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm py-16 text-center">
          <CalendarDays className="mx-auto h-9 w-9 text-gray-300 mb-2" />
          <p className="font-semibold text-gray-700">No sessions yet</p>
          <p className="text-xs text-gray-400 mt-1">
            Use &ldquo;Mark a class day&rdquo; above, or add a single session.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {groupedByDate.map(({ date, sessions }) => {
            const activeCount = sessions.filter((s) => s.status === "scheduled").length;
            const noClassCount = sessions.filter((s) => s.status === "cancelled").length;
            return (
              <div
                key={date}
                className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-gray-100 bg-gray-50/60">
                  <div className="flex items-center gap-2">
                    <CalendarDays className="h-4 w-4 text-indigo-600" />
                    <h3 className="text-sm font-black text-gray-900">{date}</h3>
                    <span className="text-[11px] font-semibold text-gray-500">
                      {sessions.length} session{sessions.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold">
                    {activeCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {activeCount} has class
                      </span>
                    )}
                    {noClassCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                        {noClassCount} no class
                      </span>
                    )}
                  </div>
                </div>

                <div className="divide-y divide-gray-100">
                  {sessions.map((sch) => {
                    const meta = STATUS_META[sch.status] || STATUS_META.scheduled;
                    return (
                      <div
                        key={sch._id}
                        className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-gray-50/70 transition-colors"
                      >
                        <span className={`h-2 w-2 rounded-full shrink-0 ${meta.dot}`} />

                        <div className="min-w-[140px] flex-1">
                          <div className="flex items-center gap-1.5 font-bold text-sm text-gray-900">
                            {sch.grade}
                            {sch.section && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-gray-100 text-gray-600">
                                {sch.section}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-gray-500">
                            {sch.classification || "All classifications"}
                            {sch.assignedTeacherName
                              ? ` · ${sch.assignedTeacherName}`
                              : " · Teacher TBD"}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-700 min-w-[110px]">
                          <Clock className="h-3.5 w-3.5 text-gray-400" />
                          {sch.startTime} - {sch.endTime}
                        </div>

                        <div className="hidden md:flex items-center gap-1.5 text-xs text-gray-500 min-w-[170px] max-w-[240px]">
                          <BookOpen className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                          <span className="truncate">
                            {sch.topic || (sch.status === "cancelled" ? "No class" : "Regular session")}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleToggleStatus(sch)}
                          disabled={sch.status === "completed"}
                          title={
                            sch.status === "completed"
                              ? "Completed sessions can be changed from Edit"
                              : "Click to switch between has class and no class"
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold border transition disabled:cursor-default disabled:opacity-90 ${meta.badge}`}
                        >
                          <meta.icon className="h-3 w-3" />
                          {meta.short}
                        </button>

                        <div className="flex items-center gap-1 ml-auto">
                          <button
                            onClick={() => openEditModal(sch)}
                            className="p-1.5 text-gray-500 hover:text-indigo-600 hover:bg-gray-100 rounded-lg transition-colors"
                            title="Edit session"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => setDeletingSchedule(sch)}
                            className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title="Delete session"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / edit modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between pb-4 border-b border-gray-100">
              <h3 className="text-lg font-black text-gray-900">
                {editingSchedule ? "Edit session" : "Add session"}
              </h3>
              <button
                onClick={() => setIsFormOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <XCircle className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="py-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-gray-700 uppercase mb-1">Date *</label>
                <EthiopianDatePicker
                  value={formDate}
                  onChange={(val) => setFormDate(val)}
                  defaultEthiopianYear={currentYear}
                  placeholder="Choose a date"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 uppercase mb-1">
                    Classification
                  </label>
                  <select
                    value={formClassification}
                    onChange={(e) => handleFormClassificationChange(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  >
                    <option value="All">All classifications</option>
                    {STUDENT_CLASSIFICATIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-gray-700 uppercase mb-1">Grade *</label>
                  <select
                    value={formGrade}
                    onChange={(e) => setFormGrade(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  >
                    {formGradeOptions.map((g) => (
                      <option key={g.value} value={g.value}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 uppercase mb-1">Start time *</label>
                  <input
                    type="time"
                    required
                    value={formStartTime}
                    onChange={(e) => setFormStartTime(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 uppercase mb-1">End time *</label>
                  <input
                    type="time"
                    required
                    value={formEndTime}
                    onChange={(e) => setFormEndTime(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-gray-700 uppercase mb-1">Status</label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as ScheduleStatus)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white font-semibold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                >
                  <option value="scheduled">Has class</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">No class</option>
                  <option value="unscheduled">Unscheduled</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-700"
              >
                {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                More details (optional)
              </button>

              {showAdvanced && (
                <div className="space-y-3 pt-1">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-gray-700 uppercase mb-1">Topic</label>
                      <input
                        type="text"
                        value={formTopic}
                        onChange={(e) => setFormTopic(e.target.value)}
                        placeholder="Lesson topic"
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 uppercase mb-1">
                        Sunday name
                      </label>
                      <input
                        type="text"
                        value={formSundayName}
                        onChange={(e) => setFormSundayName(e.target.value)}
                        placeholder="e.g. ዘወረደ"
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-gray-700 uppercase mb-1">
                        Assigned teacher
                      </label>
                      <select
                        value={formTeacherId}
                        onChange={(e) => {
                          setFormTeacherId(e.target.value);
                          const t = teachers.find((x) => x._id === e.target.value);
                          if (t) setFormTeacherName(t.name);
                        }}
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      >
                        <option value="">Select teacher</option>
                        {teachers.map((t) => (
                          <option key={t._id} value={t._id}>
                            {t.name} {t.grade ? `(${t.grade})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 uppercase mb-1">
                        Section
                      </label>
                      <input
                        type="text"
                        value={formSection}
                        onChange={(e) => setFormSection(e.target.value)}
                        placeholder="e.g. Section A"
                        className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 uppercase mb-1">Notes</label>
                    <textarea
                      rows={2}
                      value={formNotes}
                      onChange={(e) => setFormNotes(e.target.value)}
                      placeholder="Optional notes for this session"
                      className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-gray-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md disabled:opacity-50"
                >
                  {submitting ? "Saving..." : "Save session"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete confirmation */}
      {deletingSchedule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-red-600">
              <AlertTriangle className="h-6 w-6" />
              <h3 className="text-lg font-black text-gray-900">Delete session</h3>
            </div>
            <p className="text-sm text-gray-600">
              Delete the session for <strong>{deletingSchedule.grade}</strong> on{" "}
              <strong>{deletingSchedule.date}</strong>? This cannot be undone.
            </p>
            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeletingSchedule(null)}
                className="px-4 py-2 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleDelete}
                className="px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl shadow-md disabled:opacity-50"
              >
                {submitting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
