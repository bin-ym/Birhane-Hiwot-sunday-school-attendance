import type { MobileUser } from "../types";
import { getServerUrl, getToken } from "./settings";

const REQUEST_TIMEOUT_MS = 12_000;

function ensureOnline() {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new Error(
      "Internet connection is required. This app works strictly online.",
    );
  }
}

async function apiFetch(path: string, init: RequestInit = {}) {
  ensureOnline();

  const base = await getServerUrl();
  if (!base) throw new Error("Server URL is not configured");

  const token = await getToken();
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      ...init,
      headers,
      cache: "no-store",
      signal: init.signal ?? controller.signal,
    });
  } catch (err) {
    if ((err as Error)?.name === "AbortError") {
      throw new Error(
        "Server request timed out. Please check your internet connection and try again.",
      );
    }
    throw new Error(
      "Unable to reach the server. Please verify you are online.",
    );
  } finally {
    clearTimeout(timeoutId);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (data as { error?: string; message?: string }).error ||
        (data as { message?: string }).message ||
        `Request failed (${res.status})`,
    );
  }
  return data;
}

export async function loginMobile(
  serverUrl: string,
  email: string,
  password: string,
): Promise<{ token: string; user: MobileUser }> {
  ensureOnline();

  const base = (serverUrl || "").trim().replace(/\/$/, "");
  if (!base) {
    throw new Error("Server URL is required. Please check your Server settings.");
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${base}/api/v1/mobile/auth`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim(), password }),
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (err) {
    if ((err as Error)?.name === "AbortError") {
      throw new Error(
        `Connection to ${base} timed out. Please check your internet connection.`,
      );
    }
    throw new Error(
      `Cannot connect to server at ${base}. Internet connection is required (${(err as Error).message || "Network Error"}).`,
    );
  } finally {
    clearTimeout(timeoutId);
  }

  let data: { token?: string; user?: MobileUser; error?: string; message?: string } = {};
  try {
    data = await res.json();
  } catch {
    // If not JSON
  }

  if (!res.ok) {
    throw new Error(
      data?.error || data?.message || `Login failed (HTTP ${res.status})`,
    );
  }

  if (!data?.token || !data?.user) {
    throw new Error("Server returned an invalid login response. Please check server logs.");
  }

  return { token: data.token, user: data.user };
}

export async function fetchStudents(grades: string[]) {
  const params = new URLSearchParams();
  grades.forEach((g) => params.append("grade", g));
  return apiFetch(`/api/v1/students?${params.toString()}`);
}

export async function fetchAttendanceForDate(date: string) {
  return apiFetch(`/api/v1/attendance?date=${encodeURIComponent(date)}`);
}

export async function fetchSchedulesForDate(
  date: string,
  grades: string[],
): Promise<Array<{ _id: string; status?: string; classSessionId?: string }>> {
  const params = new URLSearchParams();
  params.set("date", date);
  if (grades.length === 1) {
    params.set("grade", grades[0]);
  }
  const data = await apiFetch(`/api/v1/schedules?${params.toString()}`);
  if (Array.isArray(data)) return data;
  if (Array.isArray((data as { schedules?: unknown[] })?.schedules)) {
    return (
      data as {
        schedules: Array<{ _id: string; status?: string; classSessionId?: string }>;
      }
    ).schedules;
  }
  return [];
}

export async function submitAttendance(payload: {
  date: string;
  calendar?: "ethiopian" | "gregorian";
  classSessionId?: string;
  scheduleSessionId?: string;
  attendance: Array<{
    studentId: string;
    date: string;
    present: boolean;
    hasPermission: boolean;
    reason: string;
    markedBy: string;
    timestamp: string;
  }>;
}) {
  return apiFetch("/api/v1/attendance", {
    method: "POST",
    body: JSON.stringify({
      ...payload,
      calendar: payload.calendar ?? "ethiopian",
    }),
  });
}

export async function verifyQrOnline(text: string): Promise<string | null> {
  const data = await apiFetch("/api/v1/qr/verify", {
    method: "POST",
    body: JSON.stringify({ text }),
  });
  return (data as { uniqueId?: string }).uniqueId || null;
}
