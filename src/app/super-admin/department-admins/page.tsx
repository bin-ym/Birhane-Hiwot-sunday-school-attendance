"use client";

import { useState } from "react";
import SuperAdminDepartmentAdminsPage from "@/components/SuperAdminDepartmentAdminsPage";
import GlobalFacilitatorsPage from "../facilitators/page";

type ManagementView = "admins" | "facilitators";

export default function UnifiedPeopleManagementPage() {
  const [view, setView] = useState<ManagementView>("admins");

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header>
        <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">Admin & Facilitator Management</h1>
        <p className="mt-1 text-sm text-gray-500">
          Manage department administrators and facilitator accounts in one place without duplicating user records.
        </p>
      </header>

      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        <button
          type="button"
          onClick={() => setView("admins")}
          aria-pressed={view === "admins"}
          className={`rounded-xl px-4 py-2 text-sm font-semibold ${
            view === "admins" ? "bg-indigo-600 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
          }`}
        >
          Department Admins
        </button>
        <button
          type="button"
          onClick={() => setView("facilitators")}
          aria-pressed={view === "facilitators"}
          className={`rounded-xl px-4 py-2 text-sm font-semibold ${
            view === "facilitators" ? "bg-indigo-600 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
          }`}
        >
          Global Facilitators
        </button>
      </div>

      {view === "admins" ? <SuperAdminDepartmentAdminsPage /> : <GlobalFacilitatorsPage />}
    </main>
  );
}
