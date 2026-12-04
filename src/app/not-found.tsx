// src/app/not-found.tsx
"use client";

import { useSession } from "next-auth/react";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export default function NotFound() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [redirected, setRedirected] = useState(false);

  useEffect(() => {
    if (status === "loading" || redirected) return;

    if (status === "authenticated" && session) {
      // User has an active session -> redirect to /dashboard
      // Guard against redirect loops if already on /dashboard
      if (pathname && (pathname === "/dashboard" || pathname.startsWith("/dashboard/"))) {
        return;
      }
      setRedirected(true);
      router.replace("/dashboard");
    } else {
      // User has no active session -> redirect to /login
      // Guard against redirect loops if already on /login
      if (pathname && (pathname === "/login" || pathname.startsWith("/login/"))) {
        return;
      }
      setRedirected(true);
      router.replace("/login");
    }
  }, [status, session, pathname, router, redirected]);

  // Do not display the default 404 page to users.
  // Show a clean, minimal redirect indicator while the redirect takes effect.
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
      <div className="flex flex-col items-center space-y-4">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-amber-600 border-t-transparent" />
        <p className="text-sm font-medium text-gray-600">Redirecting...</p>
      </div>
    </div>
  );
}
