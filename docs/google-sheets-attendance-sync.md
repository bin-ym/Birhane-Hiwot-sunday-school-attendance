# Google Sheets attendance sync

Submitting attendance writes the records to the application database and then
upserts them into the `App Attendance` worksheet in Google Sheets. The sync
uses a stable student/date/class-session key, so retrying a submission updates
the same rows instead of appending duplicates. Existing worksheets are not
modified; the app creates `App Attendance` the first time it can write to the
spreadsheet.

The attendance worksheet contains these columns: Record Key, Attendance Date,
Calendar, Student Record ID, Student Code, Student Name, Grade, Class Session
ID, Schedule Session ID, Status, Has Permission, Reason, Marked By, and
Recorded At. Status is `Present`, `Absent`, or `Excused`.

## Setup

1. Enable the Google Sheets API for the Google Cloud project used by the app.
2. Configure the service account credentials using either
   `GOOGLE_SERVICE_ACCOUNT_JSON`, or the existing
   `GOOGLE_SERVICE_ACCOUNT_CLIENT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`,
   and `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY_ID` variables.
3. Share the spreadsheet with the service account email as an **Editor**.
4. The integration uses `GOOGLE_ATTENDANCE_SHEET_ID` when set; otherwise it
   defaults to the spreadsheet supplied for this feature.

Attendance is saved even if Google Sheets is unavailable. In that case the
attendance screen shows a sync warning and leaves the submitted marks in place
so the facilitator can retry the submission after resolving permissions or
connectivity.
