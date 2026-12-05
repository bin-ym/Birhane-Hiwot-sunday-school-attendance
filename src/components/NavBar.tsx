"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useSidebar } from "./SidebarProvider";
import Image from "next/image";
import { NotificationBell } from "./NotificationBell";
import { useSession, signOut } from "next-auth/react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { LogOut, Settings, UserRound } from "lucide-react";

function getRoleBadgeClass(role?: string): string {
  if (!role) return "bg-gray-100 text-gray-700 border-gray-200";
  if (role.includes("Super Admin")) {
    return "bg-indigo-100 text-indigo-800 border-indigo-200";
  }
  if (role.includes("HR")) {
    return "bg-sky-100 text-sky-800 border-sky-200";
  }
  if (role.includes("Education")) {
    return "bg-emerald-100 text-emerald-800 border-emerald-200";
  }
  if (role.includes("Schedule")) {
    return "bg-amber-100 text-amber-800 border-amber-200";
  }
  if (role.includes("Facilitator")) {
    return "bg-purple-100 text-purple-800 border-purple-200";
  }
  return "bg-blue-100 text-blue-800 border-blue-200";
}

function getUserInitials(name?: string | null, email?: string | null): string {
  if (name) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }
  if (email) {
    return email.slice(0, 2).toUpperCase();
  }
  return "U";
}

export default function NavBar({ showSidebarButton = true }) {
  const { toggleSidebar } = useSidebar();
  const { data: session } = useSession();
  const pathname = usePathname();

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [institution, setInstitution] = useState({
    name: "Birhane Hiwot Sunday School",
    logoUrl: "/logo.png",
  });
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const toggleDropdown = useCallback(() => {
    setIsDropdownOpen((prev) => !prev);
  }, []);

  const closeDropdown = useCallback(() => {
    setIsDropdownOpen(false);
  }, []);

  // Close dropdown on route change
  useEffect(() => {
    closeDropdown();
  }, [pathname, closeDropdown]);

  // Click outside and Escape key handler
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        closeDropdown();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeDropdown();
        triggerRef.current?.focus();
      }
    }

    if (isDropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isDropdownOpen, closeDropdown]);

  const user = session?.user;
  const userName = user?.name || "User";
  const userEmail = user?.email || "";
  const userRole = (user as any)?.role || "Authenticated User";
  const initials = getUserInitials(user?.name, user?.email);
  const settingsHref =
    userRole === "Super Admin"
      ? "/super-admin/settings"
      : userRole === "HR Admin" || userRole === "Education Admin"
        ? "/admin/settings"
        : null;

  useEffect(() => {
    if (!session) return;
    let active = true;
    fetch("/api/v1/settings/general")
      .then(async (response) => {
        if (!response.ok) throw new Error("Failed to load institution branding settings.");
        return response.json();
      })
      .then((settings) => {
        if (!active) return;
        setInstitution({
          name: typeof settings.institutionName === "string" && settings.institutionName.trim()
            ? settings.institutionName
            : "Birhane Hiwot Sunday School",
          logoUrl: typeof settings.logoUrl === "string" && settings.logoUrl.trim()
            ? settings.logoUrl
            : "/logo.png",
        });
      })
      .catch((error) => console.error("Could not load institution branding:", error));
    return () => {
      active = false;
    };
  }, [session]);

  const handleLogout = async () => {
    closeDropdown();
    await signOut({ callbackUrl: "/login" });
  };

  return (
    <nav className="sticky top-0 z-40 flex h-[var(--app-navbar-height)] items-center justify-between bg-gradient-to-r from-blue-800 to-green-700 px-4 text-white shadow-md sm:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <Image
          src={institution.logoUrl}
          alt={`${institution.name} Logo`}
          width={36}
          height={36}
          unoptimized
          className="rounded-full bg-white p-0.5 shrink-0 shadow-sm"
          priority
        />
        <h1 className="text-base sm:text-lg md:text-xl font-bold truncate max-w-xs sm:max-w-md md:max-w-full tracking-tight">
          {institution.name}
        </h1>
      </div>

      <div className="flex items-center gap-3">
        {session && <NotificationBell />}

        {session && (
          <div className="relative" ref={dropdownRef}>
            <button
              ref={triggerRef}
              type="button"
              onClick={toggleDropdown}
              aria-expanded={isDropdownOpen}
              aria-haspopup="menu"
              aria-label="User profile and account settings"
              className="flex items-center gap-2 rounded-full p-1 text-white hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-white/40 transition-colors"
            >
              {user?.image ? (
                <Image
                  src={user.image}
                  alt={userName}
                  width={32}
                  height={32}
                  unoptimized
                  className="h-8 w-8 rounded-full object-cover ring-2 ring-white/30"
                />
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-xs font-bold text-white ring-2 ring-white/30">
                  {initials}
                </div>
              )}
              <span className="hidden text-xs font-semibold text-white/90 md:inline max-w-[120px] truncate">
                {userName}
              </span>
              <svg
                className={`h-4 w-4 text-white/70 transition-transform duration-200 ${
                  isDropdownOpen ? "rotate-180" : ""
                }`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </button>

            {isDropdownOpen && (
              <div
                role="menu"
                aria-orientation="vertical"
                className="absolute right-0 top-full mt-2 w-64 sm:w-72 rounded-2xl bg-white text-gray-900 shadow-2xl border border-gray-100 p-2 z-50 animate-in fade-in zoom-in-95 duration-150 focus:outline-none"
              >
                {/* User Information Header */}
                <div className="p-3 bg-gray-50/80 rounded-xl mb-1.5 border border-gray-100/80">
                  <div className="flex items-center gap-3">
                    {user?.image ? (
                      <Image
                        src={user.image}
                        alt={userName}
                        width={40}
                        height={40}
                        unoptimized
                        className="h-10 w-10 rounded-full object-cover shrink-0 ring-1 ring-gray-200"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-sm font-bold text-white shrink-0 shadow-sm">
                        {initials}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-gray-900 truncate">
                        {userName}
                      </p>
                      {userEmail && (
                        <p className="text-xs text-gray-500 truncate" title={userEmail}>
                          {userEmail}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="mt-2.5">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold border ${getRoleBadgeClass(
                        userRole,
                      )}`}
                    >
                      {userRole}
                    </span>
                  </div>
                </div>

                {/* Dropdown Menu Items */}
                <div className="pt-1">
                  <Link
                    href="/profile"
                    role="menuitem"
                    onClick={closeDropdown}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 focus:bg-gray-50 focus:outline-none"
                  >
                    <UserRound className="h-4 w-4 shrink-0" />
                    User Profile
                  </Link>
                  {settingsHref && (
                    <Link
                      href={settingsHref}
                      role="menuitem"
                      onClick={closeDropdown}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 focus:bg-gray-50 focus:outline-none"
                    >
                      <Settings className="h-4 w-4 shrink-0" />
                      Settings
                    </Link>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 transition-colors focus:bg-red-50 focus:outline-none"
                  >
                    <LogOut className="h-4 w-4 shrink-0" />
                    Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {showSidebarButton && (
          <button
            onClick={toggleSidebar}
            className="md:hidden text-xl sm:text-2xl p-1 text-white hover:bg-white/20 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-white/40"
            aria-label="Toggle sidebar"
          >
            ☰
          </button>
        )}
      </div>
    </nav>
  );
}
