import { google } from "googleapis";
import { createAuth } from "@/lib/googleAuth";

const DEFAULT_SPREADSHEET_ID = "1o_RCefpzD14nOjHGe6-aLUUI89VGTf3zD6D53t2JIjM";
const WORKSHEET_NAME = "App Attendance";
const WRITE_SCOPE = "https://www.googleapis.com/auth/spreadsheets";

const HEADERS = [
  "Record Key",
  "Attendance Date",
  "Calendar",
  "Student Record ID",
  "Student Code",
  "Student Name",
  "Grade",
  "Class Session ID",
  "Schedule Session ID",
  "Status",
  "Has Permission",
  "Reason",
  "Marked By",
  "Recorded At",
];

export interface AttendanceSheetEntry {
  studentId: string;
  uniqueId?: string;
  firstName?: string;
  fatherName?: string;
  grandfatherName?: string;
  date: string;
  calendar?: string;
  present: boolean;
  hasPermission?: boolean;
  reason?: string;
  markedBy?: string;
  timestamp?: string;
  grade?: string;
  classSessionId?: string;
  scheduleSessionId?: string;
}

interface AttendanceSheetRow {
  key: string;
  values: Array<string | boolean>;
}

export function buildAttendanceSheetRows(
  entries: AttendanceSheetEntry[],
): AttendanceSheetRow[] {
  const rows = new Map<string, AttendanceSheetRow>();

  for (const entry of entries) {
    const key = JSON.stringify([
      entry.studentId,
      entry.date,
      entry.classSessionId || "",
    ]);
    const hasPermission = entry.hasPermission ?? false;
    const status = entry.present
      ? "Present"
      : hasPermission
        ? "Excused"
        : "Absent";
    const studentName = [
      entry.firstName,
      entry.fatherName,
      entry.grandfatherName,
    ]
      .filter(Boolean)
      .join(" ");

    rows.set(key, {
      key,
      values: [
        key,
        entry.date,
        entry.calendar || "",
        entry.studentId,
        entry.uniqueId || "",
        studentName,
        entry.grade || "",
        entry.classSessionId || "",
        entry.scheduleSessionId || "",
        status,
        hasPermission,
        entry.reason || "",
        entry.markedBy || "",
        entry.timestamp || "",
      ],
    });
  }

  return [...rows.values()];
}

function worksheetRange(range: string): string {
  return `'${WORKSHEET_NAME}'!${range}`;
}

async function ensureWorksheet(
  sheetsApi: ReturnType<typeof google.sheets>,
  spreadsheetId: string,
): Promise<void> {
  const metadata = await sheetsApi.spreadsheets.get({
    spreadsheetId,
    fields: "sheets.properties.title",
  });
  const worksheetExists = metadata.data.sheets?.some(
    (sheet) => sheet.properties?.title === WORKSHEET_NAME,
  );

  if (!worksheetExists) {
    await sheetsApi.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{ addSheet: { properties: { title: WORKSHEET_NAME } } }],
      },
    });
  }

  const headerResponse = await sheetsApi.spreadsheets.values.get({
    spreadsheetId,
    range: worksheetRange(`A1:N1`),
  });
  const actualHeaders = headerResponse.data.values?.[0] || [];

  if (actualHeaders.length === 0) {
    await sheetsApi.spreadsheets.values.update({
      spreadsheetId,
      range: worksheetRange("A1:N1"),
      valueInputOption: "RAW",
      requestBody: { values: [HEADERS] },
    });
    return;
  }

  if (
    HEADERS.some((header, index) => actualHeaders[index] !== header) ||
    actualHeaders.length !== HEADERS.length
  ) {
    throw new Error(
      `The "${WORKSHEET_NAME}" worksheet exists but its headers do not match the attendance sync format.`,
    );
  }
}

export async function syncAttendanceToGoogleSheet(
  entries: AttendanceSheetEntry[],
): Promise<number> {
  const rows = buildAttendanceSheetRows(entries);
  if (rows.length === 0) return 0;

  const spreadsheetId =
    process.env.GOOGLE_ATTENDANCE_SHEET_ID ||
    DEFAULT_SPREADSHEET_ID;
  const auth = await createAuth([WRITE_SCOPE]);
  const sheetsApi = google.sheets({ version: "v4", auth: auth as any });

  await ensureWorksheet(sheetsApi, spreadsheetId);

  const keysResponse = await sheetsApi.spreadsheets.values.get({
    spreadsheetId,
    range: worksheetRange("A2:A"),
  });
  const rowByKey = new Map<string, number>();
  (keysResponse.data.values || []).forEach(([key], index) => {
    if (typeof key === "string" && key) rowByKey.set(key, index + 2);
  });

  const updates: Array<{ range: string; values: AttendanceSheetRow["values"][] }> = [];
  const additions: AttendanceSheetRow["values"][] = [];

  for (const row of rows) {
    const existingRow = rowByKey.get(row.key);
    if (existingRow) {
      updates.push({
        range: worksheetRange(`A${existingRow}:N${existingRow}`),
        values: [row.values],
      });
    } else {
      additions.push(row.values);
    }
  }

  if (updates.length > 0) {
    await sheetsApi.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: { valueInputOption: "RAW", data: updates },
    });
  }

  if (additions.length > 0) {
    await sheetsApi.spreadsheets.values.append({
      spreadsheetId,
      range: worksheetRange("A:N"),
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: additions },
    });
  }

  return rows.length;
}
