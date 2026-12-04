//src/components/RoleLayoutShell.tsx

"use client";
import { useSidebar } from "./SidebarProvider";
import RoleSidebar, { LinkItem } from "./RoleSidebar";
import { getRoleThemeClass } from "@/lib/roleThemes";

export default function RoleLayoutShell({
  roleTitle,
  links,
  children,
}: {
  roleTitle: string;
  links: LinkItem[];
  children: React.ReactNode;
}) {
  const { isOpen, toggleSidebar } = useSidebar();
  const roleClass = getRoleThemeClass(roleTitle);

  return (
    <div
      className={`flex min-h-[calc(100vh-var(--app-navbar-height))] flex-1 flex-col overflow-x-hidden bg-gray-50 md:h-[calc(100dvh-var(--app-navbar-height))] md:max-h-[calc(100dvh-var(--app-navbar-height))] md:min-h-0 md:flex-row ${roleClass}`}
    >
      <RoleSidebar
        roleTitle={roleTitle}
        links={links}
        isOpen={isOpen}
        toggle={toggleSidebar}
      />

      <main
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden bg-gray-50 overscroll-contain pb-[env(safe-area-inset-bottom)]"
        id="main-content"
      >
        <div className="container-responsive w-full py-4 md:py-6">{children}</div>
      </main>
    </div>
  );
}
