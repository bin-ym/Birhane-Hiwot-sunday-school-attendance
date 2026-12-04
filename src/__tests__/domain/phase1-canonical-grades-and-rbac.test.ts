/**
 * @jest-environment node
 */
import {
  GRADE_DEFINITIONS,
  GRADE_OPTIONS,
  GRADES,
  getGradeNumberByName,
  getGradeLabel,
  isLegacyAmbiguousGrade,
  isGradeInSubClassification,
  REGULAR_SUB_CLASSIFICATIONS,
  DEPARTMENTS,
} from "@/lib/constants";
import {
  isEthiopianLeapYear,
  getDaysInEthiopianMonth,
  parseEthiopianDateString,
} from "@/lib/utils";
import { canManageScheduleForDepartment, canAccess } from "@/lib/rbac";

describe("Phase 1: Canonical Grades, Sub-Classifications, Pagumē Validation, and Department RBAC", () => {
  describe("15 Canonical Grades Registry", () => {
    it("has exactly 15 canonical grade definitions", () => {
      expect(GRADE_DEFINITIONS).toHaveLength(15);
      expect(GRADE_OPTIONS).toHaveLength(15);
      expect(GRADES).toHaveLength(15);
    });

    it("verifies Grade 7 and Grade 8 stream designations", () => {
      const g7_1 = GRADE_DEFINITIONS.find((g) => g.value === "ሰባተኛ ክፍል ጥዋት");
      const g7_2 = GRADE_DEFINITIONS.find((g) => g.value === "ሰባተኛ ክፍል ከሰዓት");
      const g8_1 = GRADE_DEFINITIONS.find((g) => g.value === "ስምንተኛ ክፍል ጥዋት");
      const g8_2 = GRADE_DEFINITIONS.find((g) => g.value === "ስምንተኛ ክፍል ከሰዓት");

      expect(g7_1).toBeDefined();
      expect(g7_1?.number).toBe(7);
      expect(g7_1?.stream).toBe("7-1");
      expect(g7_1?.classificationGroup).toBe("Children");

      expect(g7_2).toBeDefined();
      expect(g7_2?.number).toBe(7);
      expect(g7_2?.stream).toBe("7-2");
      expect(g7_2?.classificationGroup).toBe("Adults");

      expect(g8_1).toBeDefined();
      expect(g8_1?.number).toBe(8);
      expect(g8_1?.stream).toBe("8-1");
      expect(g8_1?.classificationGroup).toBe("Children");

      expect(g8_2).toBeDefined();
      expect(g8_2?.number).toBe(8);
      expect(g8_2?.stream).toBe("8-2");
      expect(g8_2?.classificationGroup).toBe("Adults");
    });

    it("preserves backward compatibility for legacy unsuffixed 'ስምንተኛ ክፍል'", () => {
      expect(getGradeNumberByName("ስምንተኛ ክፍል")).toBe(8);
      expect(getGradeLabel("ስምንተኛ ክፍል")).toContain("Grade 8");
      expect(isLegacyAmbiguousGrade("ስምንተኛ ክፍል")).toBe(true);
      expect(isLegacyAmbiguousGrade("ስምንተኛ ክፍል ጥዋት")).toBe(false);
    });

    it("verifies sub-classification mapping", () => {
      expect(REGULAR_SUB_CLASSIFICATIONS).toHaveLength(2);
      expect(isGradeInSubClassification("ቅድመ መደበኛ", "Children")).toBe(true);
      expect(isGradeInSubClassification("ስድስተኛ ክፍል", "Children")).toBe(true);
      expect(isGradeInSubClassification("ሰባተኛ ክፍል ጥዋት", "Children")).toBe(true);
      expect(isGradeInSubClassification("ስምንተኛ ክፍል ጥዋት", "Children")).toBe(true);

      expect(isGradeInSubClassification("ሰባተኛ ክፍል ከሰዓት", "Adults")).toBe(true);
      expect(isGradeInSubClassification("ስምንተኛ ክፍል ከሰዓት", "Adults")).toBe(true);
      expect(isGradeInSubClassification("ዘጠነኛ ክፍል", "Adults")).toBe(true);
      expect(isGradeInSubClassification("አስራ ሁለተኛ ክፍል", "Adults")).toBe(true);

      expect(isGradeInSubClassification("ዘጠነኛ ክፍል", "Children")).toBe(false);
    });
  });

  describe("Ethiopian Calendar & Pagumē Leap Validation", () => {
    it("correctly identifies leap years across historical and future years", () => {
      // Leap rule: year % 4 === 3
      expect(isEthiopianLeapYear(1995)).toBe(true);
      expect(isEthiopianLeapYear(2011)).toBe(true);
      expect(isEthiopianLeapYear(2015)).toBe(true);
      expect(isEthiopianLeapYear(2019)).toBe(true);
      expect(isEthiopianLeapYear(2023)).toBe(true);
      expect(isEthiopianLeapYear(2027)).toBe(true);
      expect(isEthiopianLeapYear(2035)).toBe(true);

      expect(isEthiopianLeapYear(2016)).toBe(false);
      expect(isEthiopianLeapYear(2017)).toBe(false);
      expect(isEthiopianLeapYear(2018)).toBe(false);
      expect(isEthiopianLeapYear(2024)).toBe(false);
    });

    it("validates Pagumē days (5 days vs 6 days) using getDaysInEthiopianMonth", () => {
      // Leap year has 6 days in month 13
      expect(getDaysInEthiopianMonth(2015, 13)).toBe(6);
      expect(getDaysInEthiopianMonth(2019, 13)).toBe(6);

      // Non-leap year has 5 days in month 13
      expect(getDaysInEthiopianMonth(2016, 13)).toBe(5);
      expect(getDaysInEthiopianMonth(2017, 13)).toBe(5);

      // Months 1-12 have exactly 30 days
      for (let m = 1; m <= 12; m++) {
        expect(getDaysInEthiopianMonth(2015, m)).toBe(30);
        expect(getDaysInEthiopianMonth(2016, m)).toBe(30);
      }
    });

    it("parses valid Pagumē 6 in leap years and rejects it in non-leap years", () => {
      // Leap year 2015: Pagumē 6 is accepted
      const leapParse = parseEthiopianDateString("2015-13-06");
      expect(leapParse).toEqual({ year: 2015, month: 13, day: 6 });

      // Non-leap year 2016: Pagumē 6 is strictly rejected (returns null)
      const nonLeapParse = parseEthiopianDateString("2016-13-06");
      expect(nonLeapParse).toBeNull();

      // Pagumē 7 is rejected in all years
      expect(parseEthiopianDateString("2015-13-07")).toBeNull();
      expect(parseEthiopianDateString("2016-13-07")).toBeNull();

      // Pagumē 5 is accepted in all valid years
      expect(parseEthiopianDateString("2015-13-05")).toEqual({ year: 2015, month: 13, day: 5 });
      expect(parseEthiopianDateString("2016-13-05")).toEqual({ year: 2016, month: 13, day: 5 });
    });
  });

  describe("Department-Scoped Schedule RBAC", () => {
    it("verifies department scoping for Education Admin and HR Admin", () => {
      expect(DEPARTMENTS).toEqual(["Education", "HR"]);

      // Global managers
      expect(canManageScheduleForDepartment("Super Admin", "Education")).toBe(true);
      expect(canManageScheduleForDepartment("Super Admin", "HR")).toBe(true);
      expect(canManageScheduleForDepartment("Schedule Manager", "Education")).toBe(true);
      expect(canManageScheduleForDepartment("Schedule Manager", "HR")).toBe(true);

      // Scoped managers
      expect(canManageScheduleForDepartment("Education Admin", "Education")).toBe(true);
      expect(canManageScheduleForDepartment("Education Admin", "HR")).toBe(false);

      expect(canManageScheduleForDepartment("HR Admin", "HR")).toBe(true);
      expect(canManageScheduleForDepartment("HR Admin", "Education")).toBe(false);

      // Unauthorized roles
      expect(canManageScheduleForDepartment("Teacher", "Education")).toBe(false);
      expect(canManageScheduleForDepartment("Attendance Facilitator", "HR")).toBe(false);
    });

    it("confirms schedule:write permission availability", () => {
      expect(canAccess("Super Admin", "schedule:write")).toBe(true);
      expect(canAccess("Schedule Manager", "schedule:write")).toBe(true);
      expect(canAccess("Education Admin", "schedule:write")).toBe(true);
      expect(canAccess("HR Admin", "schedule:write")).toBe(true);
      expect(canAccess("Teacher", "schedule:write")).toBe(false);
    });
  });
});
