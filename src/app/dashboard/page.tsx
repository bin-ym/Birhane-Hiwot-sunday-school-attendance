// src/app/dashboard/page.tsx
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/authOptions";
import { getDefaultDashboardForRole } from "@/lib/routeHelpers";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    redirect("/login");
  }

  const destination = getDefaultDashboardForRole(session.user.role);

  // Avoid redirect loop: ensure destination never equals /dashboard
  if (destination === "/dashboard") {
    redirect("/admin/dashboard");
  }

  redirect(destination);
}
