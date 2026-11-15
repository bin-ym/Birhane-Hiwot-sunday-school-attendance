/**
 * @jest-environment node
 */
import { getRoleThemeClass } from "@/lib/roleThemes";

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

describe("Phase 2: Layout and Navigation Shell Architecture", () => {
  describe("Navbar Profile Dropdown Helpers", () => {
    it("extracts two-letter initials from multi-word names", () => {
      expect(getUserInitials("Super Admin")).toBe("SA");
      expect(getUserInitials("Abebe Bikila Kebede")).toBe("AB");
      expect(getUserInitials("HR Facilitator")).toBe("HF");
    });

    it("extracts two-letter initials from single-word names", () => {
      expect(getUserInitials("Teacher")).toBe("TE");
      expect(getUserInitials("Admin")).toBe("AD");
      expect(getUserInitials("A")).toBe("A");
    });

    it("falls back to email when name is missing or empty", () => {
      expect(getUserInitials(null, "facilitator@bhss.org")).toBe("FA");
      expect(getUserInitials("", "hr@bhss.org")).toBe("HR");
    });

    it("gracefully falls back to 'U' when both name and email are missing", () => {
      expect(getUserInitials(null, null)).toBe("U");
      expect(getUserInitials(undefined, undefined)).toBe("U");
      expect(getUserInitials("", "")).toBe("U");
    });

    it("assigns distinct theme badges per role in the profile dropdown", () => {
      expect(getRoleBadgeClass("Super Admin")).toContain("indigo");
      expect(getRoleBadgeClass("HR Admin")).toContain("sky");
      expect(getRoleBadgeClass("Education Admin")).toContain("emerald");
      expect(getRoleBadgeClass("Schedule Manager")).toContain("amber");
      expect(getRoleBadgeClass("Attendance Facilitator")).toContain("purple");
      expect(getRoleBadgeClass(undefined)).toContain("gray");
    });
  });

  describe("RoleLayoutShell & Theme Integration", () => {
    it("maps role themes to correct CSS theme classes", () => {
      expect(getRoleThemeClass("Super Admin")).toBe("role-admin");
      expect(getRoleThemeClass("HR Admin")).toBe("role-hr");
      expect(getRoleThemeClass("Education Admin")).toBe("role-education");
      expect(getRoleThemeClass("Attendance Facilitator")).toBe("role-facilitator");
      expect(getRoleThemeClass("Education Facilitator")).toBe("role-education");
      expect(getRoleThemeClass("Facilitator")).toBe("role-facilitator");
      expect(getRoleThemeClass("Unknown Role")).toBe("role-admin");
    });
  });
});
