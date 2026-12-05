"use client";

import { FormEvent, useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import { getCurrentEthiopianYear } from "@/lib/utils";

interface GeneralSettings {
  institutionName: string;
  logoUrl: string;
  contactEmail: string;
  contactPhone: string;
  atRiskAbsenceThreshold: number;
  notificationsEnabled: boolean;
}

const DEFAULT_SETTINGS: GeneralSettings = {
  institutionName: "Birhane Hiwot Sunday School",
  logoUrl: "",
  contactEmail: "",
  contactPhone: "",
  atRiskAbsenceThreshold: 2,
  notificationsEnabled: true,
};

export function GeneralSettingsTab() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/v1/settings/general")
      .then(async (response) => {
        if (!response.ok) {
          const result = await response.json().catch(() => null);
          throw new Error(result?.error || "Failed to load system settings.");
        }
        return response.json() as Promise<GeneralSettings>;
      })
      .then((result) => {
        if (active) setSettings({ ...DEFAULT_SETTINGS, ...result });
      })
      .catch((error) => {
        if (active) toast.error(error instanceof Error ? error.message : "Failed to load system settings.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await fetch("/api/v1/settings/general", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error || "Failed to save system settings.");
      setSettings({ ...DEFAULT_SETTINGS, ...result });
      toast.success("System settings saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save system settings.");
    } finally {
      setSaving(false);
    }
  };

  const update = <K extends keyof GeneralSettings>(key: K, value: GeneralSettings[K]) => {
    setSettings((current) => ({ ...current, [key]: value }));
  };

  if (loading) {
    return <p className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-500">Loading system settings…</p>;
  }

  return (
    <form onSubmit={saveSettings} className="space-y-6">
      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
        <h2 className="text-lg font-bold text-gray-900">General Settings</h2>
        <p className="mt-1 text-sm text-gray-500">Institution identity and contact information.</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-medium text-gray-700">
            Institution name
            <input
              value={settings.institutionName}
              onChange={(event) => update("institutionName", event.target.value)}
              maxLength={120}
              required
              className="rounded-lg border border-gray-300 px-3 py-2"
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium text-gray-700">
            Logo URL
            <input
              type="url"
              value={settings.logoUrl}
              onChange={(event) => update("logoUrl", event.target.value)}
              maxLength={2048}
              placeholder="https://…"
              className="rounded-lg border border-gray-300 px-3 py-2"
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium text-gray-700">
            Contact email
            <input
              type="email"
              value={settings.contactEmail}
              onChange={(event) => update("contactEmail", event.target.value)}
              maxLength={254}
              className="rounded-lg border border-gray-300 px-3 py-2"
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium text-gray-700">
            Contact phone
            <input
              type="tel"
              value={settings.contactPhone}
              onChange={(event) => update("contactPhone", event.target.value)}
              maxLength={40}
              className="rounded-lg border border-gray-300 px-3 py-2"
            />
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
        <h2 className="text-lg font-bold text-gray-900">Academic Defaults</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl bg-gray-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Calendar academic year</p>
            <p className="mt-1 text-lg font-bold text-gray-900">{getCurrentEthiopianYear()} EC</p>
            <p className="mt-1 text-xs text-gray-500">Registration windows and historical years are managed in Academic Year & Registration Windows.</p>
          </div>
          <label className="grid gap-1.5 text-sm font-medium text-gray-700">
            At-risk absence threshold (days)
            <input
              type="number"
              min={0}
              step={1}
              value={settings.atRiskAbsenceThreshold}
              onChange={(event) => update("atRiskAbsenceThreshold", Number(event.target.value))}
              required
              className="rounded-lg border border-gray-300 px-3 py-2"
            />
            <span className="text-xs font-normal text-gray-500">Students are flagged only when unique absent days are strictly greater than this value. Default: 2.</span>
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
        <h2 className="text-lg font-bold text-gray-900">Notification Settings</h2>
        <label className="mt-4 flex items-center gap-3 text-sm font-medium text-gray-700">
          <input
            type="checkbox"
            checked={settings.notificationsEnabled}
            onChange={(event) => update("notificationsEnabled", event.target.checked)}
            className="h-4 w-4 rounded border-gray-300 text-indigo-600"
          />
          Enable system notifications
        </label>
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
        <h2 className="text-lg font-bold text-gray-900">System Information & Access</h2>
        <p className="mt-1 text-sm text-gray-500">Role and permission details are available in Security & Role Permissions Matrix.</p>
        <p className="mt-3 text-xs text-gray-500">Application: Sunday School Attendance Management System</p>
      </section>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save Settings"}
        </button>
      </div>
    </form>
  );
}
