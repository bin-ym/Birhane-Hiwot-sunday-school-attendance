import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import { normalizeRole } from "@/lib/rbac";

/**
 * Determines whether API documentation routes (/api-docs, /scalar) are accessible.
 * - In non-production (development/test), docs are enabled by default.
 * - In production, docs are disabled unless ENABLE_API_DOCS=true AND the user
 *   is authenticated as Super Admin or Admin.
 */
export async function checkApiDocsAccess(): Promise<{
  allowed: boolean;
  reason?: "disabled" | "unauthorized" | "forbidden";
}> {
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    return { allowed: true };
  }

  if (process.env.ENABLE_API_DOCS !== "true") {
    return { allowed: false, reason: "disabled" };
  }

  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return { allowed: false, reason: "unauthorized" };
  }

  const role = normalizeRole(session.user.role);
  if (role !== "Super Admin") {
    return { allowed: false, reason: "forbidden" };
  }

  return { allowed: true };
}
