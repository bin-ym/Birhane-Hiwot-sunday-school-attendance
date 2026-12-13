import { NextResponse } from "next/server";
import { ApiReference } from "@scalar/nextjs-api-reference";
import { checkApiDocsAccess } from "@/lib/apiDocsGuard";

const scalarHandler = ApiReference(
  {
    url: "/api/v1/openapi",
    // Disable external proxy so auth cookies and Bearer tokens stay first-party.
    proxyUrl: "",
    withDefaultFonts: false,
  },
  {
    headers: {
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  },
);

export async function GET() {
  const access = await checkApiDocsAccess();
  if (!access.allowed) {
    if (access.reason === "unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (access.reason === "forbidden") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return NextResponse.json({ error: "Not Found" }, { status: 404 });
  }

  return scalarHandler();
}
