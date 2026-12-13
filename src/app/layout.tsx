// src/app/layout.tsx

import "./globals.css";
import NavBar from "@/components/NavBar";
import OnlineStatusBanner from "@/components/OnlineStatusBanner";
import { SidebarProvider } from "@/components/SidebarProvider";
import ClientSessionProvider from "@/components/ClientSessionProvider";

export const metadata = {
  title: "Birhane Hiwot Sunday School",
  description: "Attendance management for Birhane Hiwot Sunday School",
  icons: {
    icon: "/logo.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-gray-50 text-gray-900 min-h-screen">
        <ClientSessionProvider>
          <SidebarProvider>
            <div className="flex min-h-screen flex-col">
              <OnlineStatusBanner />
              <NavBar />
              <div className="flex min-h-0 w-full max-w-none flex-1 flex-col md:min-h-[calc(100vh-var(--app-navbar-height))]">
                {children}
              </div>
            </div>
          </SidebarProvider>
        </ClientSessionProvider>
      </body>
    </html>
  );
}
