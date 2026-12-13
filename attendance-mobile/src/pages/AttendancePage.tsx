import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import toast, { Toaster } from "react-hot-toast";
import { formatEthiopianDate } from "../lib/ethiopianDate";
import { parseQrUniqueId } from "../lib/qr";
import { submitAttendance, verifyQrOnline } from "../lib/api";
import { fullSync } from "../lib/sync";
import { normalizeGrades } from "../lib/settings";
import type { AttendanceRecord, MobileUser, StudentRecord } from "../types";
import NavBar from "../components/NavBar";
import SyncStatusBar from "../components/SyncStatusBar";
import StudentCard from "../components/StudentCard";
import QRScanner, { ScanResult } from "../components/QRScanner";
import { useNetwork } from "../hooks/useNetwork";

interface AttendancePageProps {
  user: MobileUser;
  onLogout: () => void;
}

export default function AttendancePage({ user, onLogout }: AttendancePageProps) {
  const online = useNetwork();
  const formattedDate = useMemo(() => formatEthiopianDate(new Date()), []);
  const markedBy = user.email;

  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [search, setSearch] = useState("");
  const [selectedGrade, setSelectedGrade] = useState("");
  const [showScanner, setShowScanner] = useState(false);
  const [draft, setDraft] = useState<AttendanceRecord[]>([]);
  const [activeSchedule, setActiveSchedule] = useState<{
    id: string;
    classSessionId?: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastLoadedAt, setLastLoadedAt] = useState<string>();

  const grades = normalizeGrades(user.grade);

  const handleRefresh = useCallback(
    async (silent = false) => {
      if (!online) {
        if (!silent) {
          toast.error("Internet connection is required to load attendance data.");
        }
        return;
      }
      setLoadingData(true);
      setLoadError(null);
      try {
        const result = await fullSync(formattedDate);
        setStudents(result.students);
        setDraft(result.attendance);
        setActiveSchedule(result.schedule);
        setLastLoadedAt(new Date().toISOString());
        if (!silent) {
          toast.success(`Loaded ${result.students.length} students from server`);
        }
      } catch (err) {
        const msg = (err as Error).message || "Failed to load students from server";
        setLoadError(msg);
        if (!silent) toast.error(msg);
      } finally {
        setLoadingData(false);
      }
    },
    [formattedDate, online],
  );

  useEffect(() => {
    if (online) {
      void handleRefresh(true);
    } else {
      setShowScanner(false);
    }
  }, [online, handleRefresh]);

  // Display students: default to latest academic year for teacher's grade(s)
  const currentStudents = useMemo(() => {
    if (students.length === 0) return [];
    const maxYear = Math.max(
      0,
      ...students.map((s) => parseInt(s.academicYear, 10)).filter(Boolean),
    );
    if (maxYear > 0) {
      const yearStudents = students.filter(
        (s) => s.academicYear === String(maxYear),
      );
      if (yearStudents.length > 0) return yearStudents;
    }
    return students;
  }, [students]);

  const filteredStudents = currentStudents.filter((student) => {
    const haystack =
      `${student.uniqueId} ${student.firstName} ${student.fatherName} ${student.grade}`.toLowerCase();
    return (
      (selectedGrade === "" || student.grade === selectedGrade) &&
      haystack.includes(search.toLowerCase())
    );
  });

  const getRecord = (studentId: string) =>
    draft.find((r) => r.studentId === studentId && r.date === formattedDate);

  const upsertDraft = (studentId: string, patch: Partial<AttendanceRecord>) => {
    setDraft((prev) => {
      const existing = prev.find(
        (r) => r.studentId === studentId && r.date === formattedDate,
      );
      if (existing) {
        return prev.map((r) =>
          r.studentId === studentId && r.date === formattedDate
            ? { ...r, ...patch }
            : r,
        );
      }
      return [
        ...prev,
        {
          studentId,
          date: formattedDate,
          present: false,
          hasPermission: false,
          reason: "",
          markedBy,
          timestamp: formattedDate,
          ...patch,
        },
      ];
    });
  };

  const togglePresent = (studentId: string) => {
    if (!online) {
      toast.error("You are offline. Connect to the internet to mark attendance.");
      return;
    }
    const record = getRecord(studentId);
    upsertDraft(studentId, {
      present: !record?.present,
      hasPermission: false,
      reason: "",
    });
  };

  const togglePermission = (studentId: string) => {
    if (!online) {
      toast.error("You are offline. Connect to the internet to mark attendance.");
      return;
    }
    const record = getRecord(studentId);
    upsertDraft(studentId, {
      hasPermission: !record?.hasPermission,
      present: false,
    });
  };

  const handleQrScanProcess = async (rawText: string): Promise<ScanResult> => {
    if (!online) {
      return {
        success: false,
        error:
          "Internet connection is required to verify QR codes and mark attendance.",
        scannedText: rawText,
      };
    }

    let uniqueId = parseQrUniqueId(rawText);

    if (rawText.includes("BHSSQR")) {
      try {
        const verified = await verifyQrOnline(rawText);
        if (verified) uniqueId = verified;
      } catch (err) {
        return {
          success: false,
          error:
            (err as Error).message ||
            "Online QR verification failed. Please check your connection.",
          scannedText: rawText,
        };
      }
    }

    if (!uniqueId) {
      return {
        success: false,
        error:
          "Unrecognized QR code format. Please scan a valid Sunday School QR.",
        scannedText: rawText,
      };
    }

    const cleanSearch = uniqueId.trim().toLowerCase();
    const normalizedSearch = cleanSearch.replace(/[^a-z0-9]/gi, "");

    const student = currentStudents.find((s) => {
      const sId = (s.id || "").toLowerCase();
      const sUniqueId = (s.uniqueId || "").toLowerCase();
      const normUniqueId = sUniqueId.replace(/[^a-z0-9]/gi, "");

      return (
        sUniqueId === cleanSearch ||
        sId === cleanSearch ||
        (normUniqueId.length > 0 && normUniqueId === normalizedSearch)
      );
    });

    if (!student) {
      return {
        success: false,
        error: `Student ID "${uniqueId}" was not found in your live class list (${currentStudents.length} students loaded).`,
        scannedText: rawText,
      };
    }

    const existingRecord = getRecord(student.id);
    const isAlreadyMarked = Boolean(existingRecord?.present);

    if (!isAlreadyMarked) {
      upsertDraft(student.id, {
        present: true,
        hasPermission: false,
        reason: "",
      });
    }

    const now = new Date();
    const timeStr = now.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    return {
      success: true,
      student,
      isAlreadyMarked,
      time: timeStr,
    };
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!online) {
      toast.error("You are offline. Connect to the internet to submit attendance.");
      return;
    }

    setSubmitting(true);
    try {
      let records = draft.filter((r) => r.date === formattedDate);

      if (
        !records.some((r) => r.present || r.hasPermission) &&
        currentStudents.length > 0
      ) {
        records = currentStudents.map((student) => {
          const existing = records.find((r) => r.studentId === student.id);
          return (
            existing || {
              studentId: student.id,
              date: formattedDate,
              present: false,
              hasPermission: false,
              reason: "",
              markedBy,
              timestamp: formattedDate,
            }
          );
        });
        setDraft(records);
      }

      const payload = records.map((r) => ({
        studentId: r.studentId,
        date: r.date,
        present: r.present,
        hasPermission: r.hasPermission,
        reason: r.reason || "",
        markedBy,
        timestamp: formatEthiopianDate(new Date()),
      }));

      await submitAttendance({
        date: formattedDate,
        calendar: "ethiopian",
        scheduleSessionId: activeSchedule?.id,
        classSessionId: activeSchedule?.classSessionId,
        attendance: payload,
      });

      await handleRefresh(true);
      toast.success("Attendance submitted directly to server");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <Toaster position="top-center" />
      {showScanner && online && (
        <QRScanner
          onProcessScan={handleQrScanProcess}
          onClose={() => setShowScanner(false)}
        />
      )}

      <NavBar
        user={user}
        formattedDate={formattedDate}
        grades={grades}
        online={online}
        syncing={loadingData}
        onSync={() => handleRefresh(false)}
        onLogout={onLogout}
      />

      <main className="space-y-4 px-4 py-4 max-w-4xl mx-auto">
        <SyncStatusBar
          online={online}
          lastLoadedAt={lastLoadedAt}
          loading={loadingData}
          onRefresh={() => handleRefresh(false)}
        />

        {!online && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 shadow-xs">
            <p className="font-bold">Internet Connection Required</p>
            <p className="text-xs text-red-700 mt-1">
              Offline attendance is disabled. Connect to Wi-Fi or mobile data to
              load students, scan QR codes, and submit attendance live.
            </p>
          </div>
        )}

        {online && loadError && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 shadow-xs flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-bold">Could not load students</p>
              <p className="text-xs text-red-700 mt-0.5 break-words">{loadError}</p>
            </div>
            <button
              type="button"
              onClick={() => void handleRefresh(false)}
              disabled={loadingData}
              className="shrink-0 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              Retry
            </button>
          </div>
        )}

        <div className="grid gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 Search by ID or name"
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-xs focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow outline-none"
          />
          <select
            value={selectedGrade}
            onChange={(e) => setSelectedGrade(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm shadow-xs focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow outline-none"
          >
            <option value="">All grades ({currentStudents.length} students)</option>
            {[...new Set(currentStudents.map((s) => s.grade))]
              .filter(Boolean)
              .map((grade) => (
                <option key={grade} value={grade}>
                  {grade}
                </option>
              ))}
          </select>
        </div>

        {currentStudents.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 shadow-xs">
            <p className="text-2xl mb-2">{online ? "📋" : "📡"}</p>
            <p className="font-semibold text-slate-700">
              {loadingData
                ? "Loading live student list…"
                : online
                  ? "No students loaded yet"
                  : "Offline — Cannot load students"}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {online
                ? "Tap Refresh above to load your class list from the server."
                : "Connect to the internet to load your class list."}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredStudents.map((student) => (
              <StudentCard
                key={student.id}
                student={student}
                record={getRecord(student.id)}
                disabled={!online || submitting || loadingData}
                onTogglePresent={() => togglePresent(student.id)}
                onTogglePermission={() => togglePermission(student.id)}
                onReasonChange={(reason) =>
                  upsertDraft(student.id, { reason })
                }
              />
            ))}
          </div>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 border-t border-slate-200 bg-white/95 backdrop-blur-md p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(0,0,0,0.08)] z-20">
        <div className="mx-auto flex max-w-lg gap-3">
          <button
            type="button"
            disabled={!online || submitting || currentStudents.length === 0}
            onClick={() => {
              if (!online) {
                toast.error("Connect to the internet to scan QR codes.");
                return;
              }
              setShowScanner(true);
            }}
            className="flex-1 rounded-2xl border-2 border-green-600 bg-green-50/50 py-3 text-sm font-bold text-green-700 hover:bg-green-100 active:bg-green-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <span>📷</span>
            <span>Scan QR</span>
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!online || submitting || currentStudents.length === 0}
            className="flex-[2] rounded-2xl bg-gradient-to-r from-blue-600 to-green-600 py-3 text-sm font-bold text-white shadow-md shadow-blue-500/25 transition-all hover:shadow-lg active:scale-[0.98] disabled:opacity-50 disabled:scale-100 disabled:shadow-none disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting
              ? "Submitting…"
              : online
                ? "💾 Submit Attendance"
                : "📡 Offline — Connect to Submit"}
          </button>
        </div>
      </div>
    </div>
  );
}
