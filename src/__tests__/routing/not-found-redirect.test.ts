/**
 * @jest-environment node
 */
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import CatchAllPage from "@/app/[...catchAll]/page";
import DashboardPage from "@/app/dashboard/page";
import { getDefaultDashboardForRole } from "@/lib/routeHelpers";

jest.mock("next-auth", () => ({
  getServerSession: jest.fn(),
}));

jest.mock("next/navigation", () => ({
  redirect: jest.fn((url) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

describe("404 Page Not Found and Redirect Logic", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("CatchAllPage (Unmatched Routes)", () => {
    it("redirects unauthenticated users from unknown routes to /login", async () => {
      (getServerSession as jest.Mock).mockResolvedValue(null);

      await expect(
        CatchAllPage({
          params: Promise.resolve({ catchAll: ["non-existent-page"] }),
        }),
      ).rejects.toThrow("REDIRECT:/login");

      expect(redirect).toHaveBeenCalledWith("/login");
    });

    it("redirects unauthenticated users from nested unknown routes to /login", async () => {
      (getServerSession as jest.Mock).mockResolvedValue(null);

      await expect(
        CatchAllPage({
          params: Promise.resolve({ catchAll: ["admin", "does-not-exist"] }),
        }),
      ).rejects.toThrow("REDIRECT:/login");

      expect(redirect).toHaveBeenCalledWith("/login");
    });

    it("avoids redirect loop if /login route itself is accessed via catchAll", async () => {
      (getServerSession as jest.Mock).mockResolvedValue(null);

      const result = await CatchAllPage({
        params: Promise.resolve({ catchAll: ["login"] }),
      });

      expect(redirect).not.toHaveBeenCalled();
      expect(result).toBeDefined();
    });

    it("redirects authenticated users from unknown routes to /dashboard", async () => {
      (getServerSession as jest.Mock).mockResolvedValue({
        user: { id: "u1", role: "Super Admin", email: "admin@test.com" },
      });

      await expect(
        CatchAllPage({
          params: Promise.resolve({ catchAll: ["some-random-route"] }),
        }),
      ).rejects.toThrow("REDIRECT:/dashboard");

      expect(redirect).toHaveBeenCalledWith("/dashboard");
    });

    it("redirects authenticated users from nested unknown routes to /dashboard", async () => {
      (getServerSession as jest.Mock).mockResolvedValue({
        user: { id: "u2", role: "HR Admin", email: "hr@test.com" },
      });

      await expect(
        CatchAllPage({
          params: Promise.resolve({ catchAll: ["hr", "unknown-path", "deep"] }),
        }),
      ).rejects.toThrow("REDIRECT:/dashboard");

      expect(redirect).toHaveBeenCalledWith("/dashboard");
    });

    it("avoids redirect loop if /dashboard route itself is accessed via catchAll", async () => {
      (getServerSession as jest.Mock).mockResolvedValue({
        user: { id: "u3", role: "Super Admin", email: "admin@test.com" },
      });

      const result = await CatchAllPage({
        params: Promise.resolve({ catchAll: ["dashboard"] }),
      });

      expect(redirect).not.toHaveBeenCalled();
      expect(result).toBeDefined();
    });
  });

  describe("DashboardPage Dispatcher", () => {
    it("redirects unauthenticated users from /dashboard to /login", async () => {
      (getServerSession as jest.Mock).mockResolvedValue(null);

      await expect(DashboardPage()).rejects.toThrow("REDIRECT:/login");
      expect(redirect).toHaveBeenCalledWith("/login");
    });

    it("redirects Super Admin to /super-admin/dashboard", async () => {
      (getServerSession as jest.Mock).mockResolvedValue({
        user: { id: "u1", role: "Super Admin" },
      });

      await expect(DashboardPage()).rejects.toThrow("REDIRECT:/super-admin/dashboard");
      expect(redirect).toHaveBeenCalledWith("/super-admin/dashboard");
    });

    it("redirects HR Admin to /hr", async () => {
      (getServerSession as jest.Mock).mockResolvedValue({
        user: { id: "u2", role: "HR Admin" },
      });

      await expect(DashboardPage()).rejects.toThrow("REDIRECT:/hr");
      expect(redirect).toHaveBeenCalledWith("/hr");
    });

    it("redirects Education Admin to /education", async () => {
      (getServerSession as jest.Mock).mockResolvedValue({
        user: { id: "u3", role: "Education Admin" },
      });

      await expect(DashboardPage()).rejects.toThrow("REDIRECT:/education");
      expect(redirect).toHaveBeenCalledWith("/education");
    });

    it("redirects Attendance Facilitator to /facilitator/attendance", async () => {
      (getServerSession as jest.Mock).mockResolvedValue({
        user: { id: "u4", role: "Attendance Facilitator" },
      });

      await expect(DashboardPage()).rejects.toThrow("REDIRECT:/facilitator/attendance");
      expect(redirect).toHaveBeenCalledWith("/facilitator/attendance");
    });

    it("redirects Education Facilitator to /facilitator/dashboard", async () => {
      (getServerSession as jest.Mock).mockResolvedValue({
        user: { id: "u5", role: "Education Facilitator" },
      });

      await expect(DashboardPage()).rejects.toThrow("REDIRECT:/facilitator/dashboard");
      expect(redirect).toHaveBeenCalledWith("/facilitator/dashboard");
    });

    it("redirects Schedule Manager to /schedule", async () => {
      (getServerSession as jest.Mock).mockResolvedValue({
        user: { id: "u6", role: "Schedule Manager" },
      });

      await expect(DashboardPage()).rejects.toThrow("REDIRECT:/schedule");
      expect(redirect).toHaveBeenCalledWith("/schedule");
    });

    it("redirects users with unrecognized roles to /login", async () => {
      (getServerSession as jest.Mock).mockResolvedValue({
        user: { id: "u7", role: "Unknown Role" },
      });

      await expect(DashboardPage()).rejects.toThrow("REDIRECT:/login");
      expect(redirect).toHaveBeenCalledWith("/login");
    });

    it("never redirects to /dashboard itself (avoids loop)", async () => {
      (getServerSession as jest.Mock).mockResolvedValue({
        user: { id: "u8", role: "Super Admin" },
      });

      await expect(DashboardPage()).rejects.toThrow();
      expect(redirect).not.toHaveBeenCalledWith("/dashboard");
    });
  });

  describe("getDefaultDashboardForRole", () => {
    it("returns /login for null or empty roles", () => {
      expect(getDefaultDashboardForRole(null)).toBe("/login");
      expect(getDefaultDashboardForRole(undefined)).toBe("/login");
      expect(getDefaultDashboardForRole("")).toBe("/login");
    });

    it("maps roles correctly with normalization", () => {
      expect(getDefaultDashboardForRole("Super Admin")).toBe("/super-admin/dashboard");
      expect(getDefaultDashboardForRole("super admin")).toBe("/super-admin/dashboard");
      expect(getDefaultDashboardForRole("HR Admin")).toBe("/hr");
      expect(getDefaultDashboardForRole("Education Admin")).toBe("/education");
      expect(getDefaultDashboardForRole("Attendance Facilitator")).toBe("/facilitator/attendance");
      expect(getDefaultDashboardForRole("HR Facilitator")).toBe("/facilitator/attendance");
      expect(getDefaultDashboardForRole("Education Facilitator")).toBe("/facilitator/dashboard");
      expect(getDefaultDashboardForRole("Schedule Manager")).toBe("/schedule");
    });
  });
});
