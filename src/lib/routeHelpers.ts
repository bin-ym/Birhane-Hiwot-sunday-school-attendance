// src/lib/routeHelpers.ts
import { normalizeRole } from "@/lib/rbac";

/**
 * Returns the default dashboard destination URL for a given user role.
 * Ensures the destination never points to /dashboard itself to avoid loops.
 */
export function getDefaultDashboardForRole(role: unknown): string {
  const normalized = normalizeRole(role);
  if (!normalized) {
    return "/login";
  }

  switch (normalized) {
    case "Super Admin":
      return "/super-admin/dashboard";
    case "HR Admin":
      return "/hr";
    case "Education Admin":
      return "/education";
    case "Attendance Facilitator":
      return "/facilitator/attendance";
    case "Education Facilitator":
      return "/facilitator/dashboard";
    case "Schedule Manager":
      return "/schedule";
    case "Teacher":
      return "/education";
    default:
      return "/admin/dashboard";
  }
}
