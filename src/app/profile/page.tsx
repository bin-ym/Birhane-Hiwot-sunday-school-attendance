"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { UserRound } from "lucide-react";

export default function UserProfilePage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
  }, [status, router]);

  if (status === "loading" || !session) {
    return <div className="p-8 text-center text-sm text-gray-500">Loading profile…</div>;
  }

  const user = session.user as typeof session.user & { role?: string };

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <section className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-3 border-b border-gray-100 pb-5">
          <div className="rounded-2xl bg-indigo-50 p-3 text-indigo-700">
            <UserRound className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-900">User Profile</h1>
            <p className="text-sm text-gray-500">Your signed-in account details.</p>
          </div>
        </div>
        <dl className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl bg-gray-50 p-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">Name</dt>
            <dd className="mt-1 break-words text-sm font-semibold text-gray-900">{user.name || "Not provided"}</dd>
          </div>
          <div className="rounded-xl bg-gray-50 p-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">Email</dt>
            <dd className="mt-1 break-words text-sm font-semibold text-gray-900">{user.email || "Not provided"}</dd>
          </div>
          <div className="rounded-xl bg-gray-50 p-4 sm:col-span-2">
            <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">Role</dt>
            <dd className="mt-1 text-sm font-semibold text-gray-900">{user.role || "Authenticated User"}</dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
