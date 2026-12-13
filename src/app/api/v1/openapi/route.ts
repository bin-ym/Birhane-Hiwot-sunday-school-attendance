import { NextResponse } from "next/server";
import { checkApiDocsAccess } from "@/lib/apiDocsGuard";
import openapiSpec from "@/lib/openapi.json";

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

  return NextResponse.json(openapiSpec, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
