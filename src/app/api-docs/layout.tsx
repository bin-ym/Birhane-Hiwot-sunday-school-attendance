import { notFound, redirect } from "next/navigation";
import { checkApiDocsAccess } from "@/lib/apiDocsGuard";

export const dynamic = "force-dynamic";

export default async function ApiDocsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const access = await checkApiDocsAccess();
  if (!access.allowed) {
    if (access.reason === "unauthorized") {
      redirect("/login?callbackUrl=/api-docs");
    }
    notFound();
  }

  return <>{children}</>;
}
