import { buildAttendanceSheetRows } from "@/lib/googleAttendanceSync";

describe("buildAttendanceSheetRows", () => {
  const baseEntry = {
    studentId: "student-1",
    uniqueId: "BH-001",
    firstName: "Abebe",
    fatherName: "Kebede",
    date: "10 Tikimt 2018",
    calendar: "ethiopian",
    present: false,
    classSessionId: "class-1",
  };

  it("maps present and excused records into readable sheet rows", () => {
    const [present, excused] = buildAttendanceSheetRows([
      { ...baseEntry, present: true },
      { ...baseEntry, studentId: "student-2", hasPermission: true },
    ]);

    expect(present.values[9]).toBe("Present");
    expect(present.values[5]).toBe("Abebe Kebede");
    expect(excused.values[9]).toBe("Excused");
    expect(excused.values[10]).toBe(true);
  });

  it("deduplicates retries by student, date, and class session", () => {
    const rows = buildAttendanceSheetRows([
      { ...baseEntry, present: true },
      { ...baseEntry, present: false, reason: "Updated mark" },
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0].values[9]).toBe("Absent");
    expect(rows[0].values[11]).toBe("Updated mark");
  });
});
