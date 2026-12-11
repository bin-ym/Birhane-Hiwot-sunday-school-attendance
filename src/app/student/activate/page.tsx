"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function StudentActivationPage() {
  const router = useRouter();
  const [form, setForm] = useState({ uniqueId: "", phone: "", birthYear: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  return (
    <main className="min-h-screen bg-gradient-to-br from-blue-50 to-green-50 px-4 py-10">
      <section className="mx-auto w-full max-w-md rounded-3xl border border-white bg-white p-6 shadow-xl sm:p-8">
        <h1 className="text-2xl font-bold text-blue-900">Activate Student Account</h1>
        <p className="mt-2 text-sm text-gray-600">
          Verify your registered details, then choose a password.
        </p>
        <form
          className="mt-6 space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            setError("");
            setLoading(true);
            try {
              const response = await fetch("/api/v1/student-portal/activate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(form),
              });
              const data = await response.json();
              if (!response.ok) throw new Error(data.error || "Activation failed.");
              router.push("/login");
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setLoading(false);
            }
          }}
        >
          {[
            ["uniqueId", "Student ID", "text"],
            ["phone", "Registered phone number", "tel"],
            ["birthYear", "Birth year", "text"],
            ["password", "Password (minimum 8 characters)", "password"],
          ].map(([key, label, type]) => (
            <label key={key} className="block text-sm font-medium text-gray-700">
              {label}
              <input
                type={type}
                required
                minLength={key === "password" ? 8 : undefined}
                value={form[key as keyof typeof form]}
                onChange={(event) =>
                  setForm((current) => ({ ...current, [key]: event.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-3 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </label>
          ))}
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-blue-700 px-4 py-3 font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {loading ? "Activating..." : "Activate Account"}
          </button>
        </form>
        <Link href="/login" className="mt-5 block text-center text-sm font-medium text-blue-700">
          Back to sign in
        </Link>
      </section>
    </main>
  );
}
