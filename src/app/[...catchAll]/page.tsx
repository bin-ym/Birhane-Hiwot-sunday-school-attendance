// src/app/[...catchAll]/page.tsx
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/authOptions";

export const dynamic = "force-dynamic";

interface CatchAllProps {
  params: Promise<{ catchAll?: string[] }>;
}

export default async function CatchAllPage({ params }: CatchAllProps) {
  const resolvedParams = await params;
  const segments = resolvedParams?.catchAll || [];
  const pathname = "/" + segments.join("/");

  // Check the authentication session before redirecting
  const session = await getServerSession(authOptions);

  if (session?.user) {
    // Active session -> redirect to /dashboard
    // Avoid redirect loops if the dashboard route itself is unavailable or already targeted
    if (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) {
      return (
        <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
          <h1 className="text-xl font-semibold text-gray-800">Dashboard Unavailable</h1>
          <p className="mt-2 text-sm text-gray-500">
            The requested dashboard route could not be found. Please contact your administrator.
          </p>
        </div>
      );
    }

    redirect("/dashboard");
  } else {
    // No active session -> redirect to /login
    // Avoid redirect loops if the login route itself is unavailable or already targeted
    if (pathname === "/login" || pathname.startsWith("/login/")) {
      return (
        <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
          <h1 className="text-xl font-semibold text-gray-800">Login Unavailable</h1>
          <p className="mt-2 text-sm text-gray-500">
            The login route is currently unavailable. Please contact your administrator.
          </p>
        </div>
      );
    }

    redirect("/login");
  }
}
