"use client";

import { useEffect, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import Image from "next/image";

type DashboardData = {
  student: {
    uniqueId: string;
    name: string;
    christianName?: string;
    photoDataUrl?: string;
    grade?: string;
    classSessionName?: string;
    classification?: string;
    academicYear?: string;
    status?: string;
  };
  summary: {
    attendanceRecords: number;
    present: number;
    absent: number;
    resultsCount: number;
    paidPayments: number;
  };
  attendance: Array<{ date: string; present: boolean; hasPermission: boolean; reason?: string }>;
  results: Array<{ id?: string; subjectName: string; totalScore?: number; grade?: string; academicYear: string; remarks?: string }>;
  payments: Array<{ academicYear?: string; status?: string; amount?: number; date?: string; description?: string; data?: Record<string, { status?: string; amount?: number }> }>;
  enrollment: { grade?: string; gradeNumber?: number; section?: string | null; classification?: string; status?: string; academicYear?: string } | null;
};

export default function StudentPortalPage() {
  const { status } = useSession();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("overview");

  useEffect(() => {
    if (status === "unauthenticated") {
      window.location.href = "/login";
      return;
    }
    if (status !== "authenticated") return;

    fetch("/api/v1/student-portal/dashboard")
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Unable to load portal.");
        return body as DashboardData;
      })
      .then(setData)
      .catch((err) => setError((err as Error).message));
  }, [status]);

  if (status === "loading" || (status === "authenticated" && !data && !error)) {
    return <main className="grid min-h-screen place-items-center text-gray-500">Loading portal...</main>;
  }

  if (error) {
    return (
      <main className="grid min-h-screen place-items-center px-4">
        <div className="rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <p className="text-red-700">{error}</p>
          <button onClick={() => signOut({ callbackUrl: "/login" })} className="mt-4 text-sm font-semibold text-blue-700">
            Sign out
          </button>
        </div>
      </main>
    );
  }

  if (!data) return null;

  const tabs = ["overview", "attendance", "results", "payments", "profile"];

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Image src="/logo.png" alt="Birhane Hiwot" width={44} height={44} className="rounded-full" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Student Portal</p>
              <p className="font-bold text-slate-900">{data.student.name}</p>
            </div>
          </div>
          <button onClick={() => signOut({ callbackUrl: "/login" })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Sign out
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <nav className="mb-6 flex gap-2 overflow-x-auto border-b border-slate-200 pb-2">
          {tabs.map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold capitalize ${activeTab === tab ? "bg-blue-700 text-white" : "text-slate-600 hover:bg-white"}`}
            >
              {tab}
            </button>
          ))}
        </nav>

        {activeTab === "overview" && (
          <>
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Present", data.summary.present, "text-emerald-700"],
                ["Absent", data.summary.absent, "text-red-700"],
                ["Results", data.summary.resultsCount, "text-blue-700"],
                ["Paid Payments", data.summary.paidPayments, "text-amber-700"],
              ].map(([label, value, color]) => (
                <div key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-sm text-slate-500">{label}</p>
                  <p className={`mt-2 text-3xl font-bold ${color}`}>{value}</p>
                </div>
              ))}
            </section>
            <section className="mt-4 grid gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="font-bold text-slate-900">Academic details</h2>
                <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
                  <div><dt className="text-slate-500">Student ID</dt><dd className="mt-1 font-semibold">{data.student.uniqueId}</dd></div>
                  <div><dt className="text-slate-500">Grade</dt><dd className="mt-1 font-semibold">{data.enrollment?.grade || data.student.grade || "-"}</dd></div>
                  <div><dt className="text-slate-500">Class</dt><dd className="mt-1 font-semibold">{data.student.classSessionName || "-"}</dd></div>
                  <div><dt className="text-slate-500">Enrollment</dt><dd className="mt-1 font-semibold">{data.enrollment?.status || data.student.status || "-"}</dd></div>
                </dl>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="font-bold text-slate-900">Latest result</h2>
                {data.results[0] ? (
                  <div className="mt-4 flex items-end justify-between">
                    <div><p className="text-lg font-semibold">{data.results[0].subjectName}</p><p className="text-sm text-slate-500">{data.results[0].academicYear}</p></div>
                    <p className="text-3xl font-bold text-blue-700">{data.results[0].grade || data.results[0].totalScore || "-"}</p>
                  </div>
                ) : <p className="mt-4 text-sm text-slate-500">No published results.</p>}
              </div>
            </section>
          </>
        )}

        {activeTab === "attendance" && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b px-5 py-4 font-bold">Attendance history</div>
            <div className="divide-y">
              {data.attendance.map((record, index) => (
                <div key={`${record.date}-${index}`} className="flex items-center justify-between px-5 py-4 text-sm">
                  <div><p className="font-semibold">{record.date}</p>{record.reason && <p className="text-slate-500">{record.reason}</p>}</div>
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${record.present ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{record.present ? "Present" : record.hasPermission ? "Permitted absence" : "Absent"}</span>
                </div>
              ))}
              {data.attendance.length === 0 && <p className="px-5 py-8 text-center text-sm text-slate-500">No attendance records.</p>}
            </div>
          </section>
        )}

        {activeTab === "results" && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b px-5 py-4 font-bold">Exam results</div>
            <div className="divide-y">
              {data.results.map((result) => (
                <div key={result.id || `${result.subjectName}-${result.academicYear}`} className="grid gap-2 px-5 py-4 sm:grid-cols-[1fr_100px_80px] sm:items-center">
                  <div><p className="font-semibold">{result.subjectName}</p><p className="text-sm text-slate-500">{result.academicYear}</p></div>
                  <p className="text-sm text-slate-600">Score: {result.totalScore ?? "-"}</p>
                  <p className="text-right text-lg font-bold text-blue-700">{result.grade || "-"}</p>
                </div>
              ))}
              {data.results.length === 0 && <p className="px-5 py-8 text-center text-sm text-slate-500">No published results.</p>}
            </div>
          </section>
        )}

        {activeTab === "payments" && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="font-bold">Payment status</h2>
            {data.payments.length ? (
              <div className="mt-4 divide-y">
                {data.payments.map((payment, index) => (
                  <div key={`${payment.academicYear}-${index}`} className="flex justify-between py-3 text-sm">
                    <div><p className="font-semibold">{payment.description || payment.academicYear || "Payment"}</p><p className="text-slate-500">{payment.date || ""}</p></div>
                    <span className="font-bold">{payment.status || "Pending"}</span>
                  </div>
                ))}
              </div>
            ) : <p className="mt-4 text-sm text-slate-500">No payment records.</p>}
          </section>
        )}

        {activeTab === "profile" && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="font-bold">Personal details</h2>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              {[
                ["Name", data.student.name],
                ["Christian name", data.student.christianName || "-"],
                ["Student ID", data.student.uniqueId],
                ["Grade", data.enrollment?.grade || data.student.grade || "-"],
                ["Classification", data.enrollment?.classification || data.student.classification || "-"],
                ["Academic year", data.enrollment?.academicYear || data.student.academicYear || "-"],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-slate-50 p-4">
                  <dt className="text-xs uppercase text-slate-500">{label}</dt>
                  <dd className="mt-1 font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
    </main>
  );
}
