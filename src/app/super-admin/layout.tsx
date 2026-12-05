"use client";

import RoleLayoutShell from "@/components/RoleLayoutShell";

const superAdminLinks = [
  { label: "Dashboard", href: "/super-admin/dashboard" },
  { label: "Global Students", href: "/super-admin/students" },
  { label: "Student ID Cards", href: "/super-admin/id-cards" },
  { label: "Registration & Class Schedule", href: "/super-admin/settings" },
  { label: "Admin & Facilitator Management", href: "/super-admin/department-admins" },
  { label: "Roles & Permissions", href: "/super-admin/roles" },
  { label: "Reports", href: "/super-admin/reports" },
  { label: "Audit Logs", href: "/super-admin/audit-logs" },
  { label: "System Health", href: "/super-admin/system-health" },
];

export default function SuperAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <RoleLayoutShell roleTitle="Super Admin" links={superAdminLinks}>
      {children}
    </RoleLayoutShell>
  );
}
