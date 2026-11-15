import { NextRequest, NextResponse } from "next/server";
import { requireAuth, sanitizeError } from "@/lib/apiAuth";
import { enforceRateLimit } from "@/lib/rateLimit";
import { getCorsHeaders, handleCorsPreflight } from "@/lib/cors";
import { resolveAttendanceRoster } from "@/lib/attendanceService";
import { StudentClassification } from "@/lib/models";

export async function OPTIONS(req: NextRequest) {
  return handleCorsPreflight(req);
}

export async function GET(req: NextRequest) {
  const cors = getCorsHeaders(req.headers.get("origin"));
  const { error } = await requireAuth(req);
  if (error) {
    Object.entries(cors).forEach(([k, v]) => error.headers.set(k, v));
    return error;
  }

  const rl = await enforceRateLimit(req, { maxRequests: 60, windowMs: 60_000 });
  if (rl) {
    Object.entries(cors).forEach(([k, v]) => rl.headers.set(k, v));
    return rl;
  }

  try {
    const url = new URL(req.url);
    const academicYear = url.searchParams.get("academicYear");
    const date = url.searchParams.get("date");
    const classSessionId = url.searchParams.get("classSessionId") || undefined;
    const grade = url.searchParams.get("grade") || undefined;
    const classification =
      (url.searchParams.get("classification") as StudentClassification) ||
      undefined;
    const department = url.searchParams.get("department") || undefined;
    const section = url.searchParams.get("section") || undefined;

    if (!academicYear) {
      return NextResponse.json(
        { error: "academicYear is required" },
        { status: 400, headers: cors },
      );
    }
    if (!date) {
      return NextResponse.json(
        { error: "date is required" },
        { status: 400, headers: cors },
      );
    }

    const roster = await resolveAttendanceRoster({
      academicYear,
      date,
      classSessionId,
      grade,
      classification,
      department,
      section,
    });

    return NextResponse.json(roster, { status: 200, headers: cors });
  } catch (err) {
    return NextResponse.json(
      { error: sanitizeError(err) },
      { status: 500, headers: cors },
    );
  }
}
