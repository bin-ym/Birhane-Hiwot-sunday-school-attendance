/**
 * @jest-environment node
 */
import { ObjectId, Db } from "mongodb";
import {
  resolveGradeIdentity,
  isGradeAllowedForCategory,
  AFTERNOON_CHILDREN_REGISTRATION_GRADES,
  AFTERNOON_ADULTS_REGISTRATION_GRADES,
  getGradeNumberByName,
  getGradeLabel,
  schools,
  addresses,
} from "@/lib/constants";
import {
  isGradeOfferedBySession,
  validateStudentCreationBody,
  ensureStudentCreationAllowed,
} from "@/lib/studentService";
import { CANONICAL_CLASS_TEMPLATES } from "@/lib/classSessionService";
import { getCurrentEthiopianYear } from "@/lib/utils";

describe("BHSS Student Registration Category, Grades & Validation Suite", () => {
  const currentYear = String(getCurrentEthiopianYear());

  // =========================================================================
  // 1. STABLE GRADE / STREAM RESOLVER
  // =========================================================================
  describe("1. Stable Grade/Stream Resolver (resolveGradeIdentity)", () => {
    it("resolves Grade 7-1 (Saturday / Morning) for both UI labels and historical labels", () => {
      // Requested UI label
      const sat = resolveGradeIdentity("ሰባተኛ ክፍል ቅዳሜ");
      expect(sat.gradeNumber).toBe(7);
      expect(sat.stream).toBe("7-1");

      // Historical label
      const morning = resolveGradeIdentity("ሰባተኛ ክፍል ጥዋት");
      expect(morning.gradeNumber).toBe(7);
      expect(morning.stream).toBe("7-1");

      // Stream codes
      expect(resolveGradeIdentity("7-1").stream).toBe("7-1");
      expect(resolveGradeIdentity("07-1").stream).toBe("7-1");
      expect(resolveGradeIdentity("Grade 7-1").stream).toBe("7-1");
    });

    it("resolves Grade 7-2 (Sunday / Afternoon) for both UI labels and historical labels", () => {
      // Requested UI label
      const sun = resolveGradeIdentity("ሰባተኛ ክፍል እሁድ");
      expect(sun.gradeNumber).toBe(7);
      expect(sun.stream).toBe("7-2");

      // Historical label
      const afternoon = resolveGradeIdentity("ሰባተኛ ክፍል ከሰዓት");
      expect(afternoon.gradeNumber).toBe(7);
      expect(afternoon.stream).toBe("7-2");

      // Stream codes
      expect(resolveGradeIdentity("7-2").stream).toBe("7-2");
      expect(resolveGradeIdentity("07-2").stream).toBe("7-2");
      expect(resolveGradeIdentity("Grade 7-2").stream).toBe("7-2");
    });

    it("resolves Grade 8-1 (Saturday / Morning) for both UI labels and historical labels", () => {
      // Requested UI label
      const sat = resolveGradeIdentity("ስምንተኛ ክፍል ቅዳሜ");
      expect(sat.gradeNumber).toBe(8);
      expect(sat.stream).toBe("8-1");

      // Historical label
      const morning = resolveGradeIdentity("ስምንተኛ ክፍል ጥዋት");
      expect(morning.gradeNumber).toBe(8);
      expect(morning.stream).toBe("8-1");

      // Stream codes
      expect(resolveGradeIdentity("8-1").stream).toBe("8-1");
      expect(resolveGradeIdentity("08-1").stream).toBe("8-1");
      expect(resolveGradeIdentity("Grade 8-1").stream).toBe("8-1");
    });

    it("resolves Grade 8-2 (Sunday / Afternoon) for both UI labels and historical labels", () => {
      // Requested UI label
      const sun = resolveGradeIdentity("ስምንተኛ ክፍል እሁድ");
      expect(sun.gradeNumber).toBe(8);
      expect(sun.stream).toBe("8-2");

      // Historical label
      const afternoon = resolveGradeIdentity("ስምንተኛ ክፍል ከሰዓት");
      expect(afternoon.gradeNumber).toBe(8);
      expect(afternoon.stream).toBe("8-2");

      // Stream codes
      expect(resolveGradeIdentity("8-2").stream).toBe("8-2");
      expect(resolveGradeIdentity("08-2").stream).toBe("8-2");
      expect(resolveGradeIdentity("Grade 8-2").stream).toBe("8-2");
    });

    it("resolves non-streamed general grades with null stream", () => {
      expect(resolveGradeIdentity("ቅድመ መደበኛ")).toEqual({ gradeNumber: 0, stream: null, canonicalLabel: "ቅድመ መደበኛ" });
      expect(resolveGradeIdentity("አንደኛ ክፍል")).toEqual({ gradeNumber: 1, stream: null, canonicalLabel: "አንደኛ ክፍል" });
      expect(resolveGradeIdentity("ሁለተኛ ክፍል")).toEqual({ gradeNumber: 2, stream: null, canonicalLabel: "ሁለተኛ ክፍል" });
      expect(resolveGradeIdentity("ሦስተኛ ክፍል")).toEqual({ gradeNumber: 3, stream: null, canonicalLabel: "ሦስተኛ ክፍል" });
      expect(resolveGradeIdentity("አራተኛ ክፍል")).toEqual({ gradeNumber: 4, stream: null, canonicalLabel: "አራተኛ ክፍል" });
      expect(resolveGradeIdentity("አምስተኛ ክፍል")).toEqual({ gradeNumber: 5, stream: null, canonicalLabel: "አምስተኛ ክፍል" });
      expect(resolveGradeIdentity("ስድስተኛ ክፍል")).toEqual({ gradeNumber: 6, stream: null, canonicalLabel: "ስድስተኛ ክፍል" });
      expect(resolveGradeIdentity("ዘጠነኛ ክፍል")).toEqual({ gradeNumber: 9, stream: null, canonicalLabel: "ዘጠነኛ ክፍል" });
      expect(resolveGradeIdentity("አስረኛ ክፍል")).toEqual({ gradeNumber: 10, stream: null, canonicalLabel: "አስረኛ ክፍል" });
      expect(resolveGradeIdentity("አስራ አንደኛ ክፍል")).toEqual({ gradeNumber: 11, stream: null, canonicalLabel: "አስራ አንደኛ ክፍል" });
      expect(resolveGradeIdentity("አስራ ሁለተኛ ክፍል")).toEqual({ gradeNumber: 12, stream: null, canonicalLabel: "አስራ ሁለተኛ ክፍል" });
    });

    it("supports helper lookup functions getGradeLabel and getGradeNumberByName", () => {
      expect(getGradeNumberByName("ሰባተኛ ክፍል ቅዳሜ")).toBe(7);
      expect(getGradeNumberByName("ሰባተኛ ክፍል እሁድ")).toBe(7);
      expect(getGradeNumberByName("ስምንተኛ ክፍል ቅዳሜ")).toBe(8);
      expect(getGradeNumberByName("ስምንተኛ ክፍል እሁድ")).toBe(8);

      expect(getGradeLabel("ሰባተኛ ክፍል ቅዳሜ")).toBe("ሰባተኛ ክፍል ቅዳሜ · 7-1");
      expect(getGradeLabel("ሰባተኛ ክፍል እሁድ")).toBe("ሰባተኛ ክፍል እሁድ · 7-2");
      expect(getGradeLabel("ስምንተኛ ክፍል ቅዳሜ")).toBe("ስምንተኛ ክፍል ቅዳሜ · 8-1");
      expect(getGradeLabel("ስምንተኛ ክፍል እሁድ")).toBe("ስምንተኛ ክፍል እሁድ · 8-2");
    });
  });

  // =========================================================================
  // 2. CATEGORY -> GRADE MATRIX ENFORCEMENT
  // =========================================================================
  describe("2. Category -> Grade Matrix (isGradeAllowedForCategory)", () => {
    describe("Category: ከሰዓት ህጻናት (Afternoon Children)", () => {
      it("allows ONLY the 4 canonical grades for Afternoon Children", () => {
        // Exactly the 4 permitted grades:
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "አምስተኛ ክፍል")).toBe(true);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "ስድስተኛ ክፍል")).toBe(true);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "ሰባተኛ ክፍል ቅዳሜ")).toBe(true);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "ስምንተኛ ክፍል ቅዳሜ")).toBe(true);

        // Also accepts stable stream IDs and historical morning labels:
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "7-1")).toBe(true);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "8-1")).toBe(true);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "ሰባተኛ ክፍል ጥዋት")).toBe(true);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "ስምንተኛ ክፍል ጥዋት")).toBe(true);
      });

      it("strictly REJECTS Sunday/Adult grades and lower/higher grades", () => {
        // Sunday stream 2 grades must NOT be allowed:
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "ሰባተኛ ክፍል እሁድ")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "ሰባተኛ ክፍል ከሰዓት")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "ስምንተኛ ክፍል እሁድ")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "ስምንተኛ ክፍል ከሰዓት")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "7-2")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "8-2")).toBe(false);

        // Higher grades (9-12) must NOT be allowed:
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "ዘጠነኛ ክፍል")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "አስረኛ ክፍል")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "አስራ አንደኛ ክፍል")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "አስራ ሁለተኛ ክፍል")).toBe(false);

        // Lower grades (0-4) must NOT be allowed:
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "ቅድመ መደበኛ")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "አንደኛ ክፍል")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "ሁለተኛ ክፍል")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "ሦስተኛ ክፍል")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት ህጻናት", "አራተኛ ክፍል")).toBe(false);
      });
    });

    describe("Category: ከሰዓት አዋቂ (Afternoon Adults)", () => {
      it("allows ONLY the 6 canonical grades for Afternoon Adults", () => {
        // Exactly the 6 permitted grades:
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "ሰባተኛ ክፍል እሁድ")).toBe(true);
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "ስምንተኛ ክፍል እሁድ")).toBe(true);
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "ዘጠነኛ ክፍል")).toBe(true);
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "አስረኛ ክፍል")).toBe(true);
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "አስራ አንደኛ ክፍል")).toBe(true);
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "አስራ ሁለተኛ ክፍል")).toBe(true);

        // Also accepts stable stream IDs and historical afternoon labels:
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "7-2")).toBe(true);
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "8-2")).toBe(true);
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "ሰባተኛ ክፍል ከሰዓት")).toBe(true);
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "ስምንተኛ ክፍል ከሰዓት")).toBe(true);
      });

      it("strictly REJECTS Saturday/Children grades and lower grades", () => {
        // Saturday stream 1 grades must NOT be allowed:
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "ሰባተኛ ክፍል ቅዳሜ")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "ሰባተኛ ክፍል ጥዋት")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "ስምንተኛ ክፍል ቅዳሜ")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "ስምንተኛ ክፍል ጥዋት")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "7-1")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "8-1")).toBe(false);

        // Lower grades (0-6) must NOT be allowed:
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "አምስተኛ ክፍል")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "ስድስተኛ ክፍል")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "ቅድመ መደበኛ")).toBe(false);
        expect(isGradeAllowedForCategory("ከሰዓት አዋቂ", "አንደኛ ክፍል")).toBe(false);
      });
    });

    it("exposes the exact constant arrays for registration UI", () => {
      expect(AFTERNOON_CHILDREN_REGISTRATION_GRADES).toEqual([
        "አምስተኛ ክፍል",
        "ስድስተኛ ክፍል",
        "ሰባተኛ ክፍል ቅዳሜ",
        "ስምንተኛ ክፍል ቅዳሜ",
      ]);

      expect(AFTERNOON_ADULTS_REGISTRATION_GRADES).toEqual([
        "ሰባተኛ ክፍል እሁድ",
        "ስምንተኛ ክፍል እሁድ",
        "ዘጠነኛ ክፍል",
        "አስረኛ ክፍል",
        "አስራ አንደኛ ክፍል",
        "አስራ ሁለተኛ ክፍል",
      ]);
    });
  });

  // =========================================================================
  // 3. NO FUZZY MATCHING BETWEEN STREAMS (isGradeOfferedBySession)
  // =========================================================================
  describe("3. Stream Matching (isGradeOfferedBySession)", () => {
    const saturdayChildrenSessionGrades = [
      "አምስተኛ ክፍል",
      "ስድስተኛ ክፍል",
      "ሰባተኛ ክፍል ቅዳሜ",
      "ስምንተኛ ክፍል ቅዳሜ",
      "5",
      "6",
      "7-1",
      "8-1",
    ];

    const sundayAdultsSessionGrades = [
      "ሰባተኛ ክፍል እሁድ",
      "ስምንተኛ ክፍል እሁድ",
      "ዘጠነኛ ክፍል",
      "አስረኛ ክፍል",
      "አስራ አንደኛ ክፍል",
      "አስራ ሁለተኛ ክፍል",
      "7-2",
      "8-2",
      "9",
      "10",
      "11",
      "12",
    ];

    it("allows matching stream in Saturday Children session", () => {
      expect(isGradeOfferedBySession(saturdayChildrenSessionGrades, "ሰባተኛ ክፍል ቅዳሜ")).toBe(true);
      expect(isGradeOfferedBySession(saturdayChildrenSessionGrades, "7-1")).toBe(true);
      expect(isGradeOfferedBySession(saturdayChildrenSessionGrades, "ሰባተኛ ክፍል ጥዋት")).toBe(true);
      expect(isGradeOfferedBySession(saturdayChildrenSessionGrades, "ስምንተኛ ክፍል ቅዳሜ")).toBe(true);
      expect(isGradeOfferedBySession(saturdayChildrenSessionGrades, "8-1")).toBe(true);
    });

    it("rejects non-matching stream in Saturday Children session (NO fuzzy matching to 7-2 / 8-2)", () => {
      expect(isGradeOfferedBySession(saturdayChildrenSessionGrades, "ሰባተኛ ክፍል እሁድ")).toBe(false);
      expect(isGradeOfferedBySession(saturdayChildrenSessionGrades, "7-2")).toBe(false);
      expect(isGradeOfferedBySession(saturdayChildrenSessionGrades, "ሰባተኛ ክፍል ከሰዓት")).toBe(false);
      expect(isGradeOfferedBySession(saturdayChildrenSessionGrades, "ስምንተኛ ክፍል እሁድ")).toBe(false);
      expect(isGradeOfferedBySession(saturdayChildrenSessionGrades, "8-2")).toBe(false);
    });

    it("allows matching stream in Sunday Adults session", () => {
      expect(isGradeOfferedBySession(sundayAdultsSessionGrades, "ሰባተኛ ክፍል እሁድ")).toBe(true);
      expect(isGradeOfferedBySession(sundayAdultsSessionGrades, "7-2")).toBe(true);
      expect(isGradeOfferedBySession(sundayAdultsSessionGrades, "ሰባተኛ ክፍል ከሰዓት")).toBe(true);
      expect(isGradeOfferedBySession(sundayAdultsSessionGrades, "ስምንተኛ ክፍል እሁድ")).toBe(true);
      expect(isGradeOfferedBySession(sundayAdultsSessionGrades, "8-2")).toBe(true);
    });

    it("rejects non-matching stream in Sunday Adults session (NO fuzzy matching to 7-1 / 8-1)", () => {
      expect(isGradeOfferedBySession(sundayAdultsSessionGrades, "ሰባተኛ ክፍል ቅዳሜ")).toBe(false);
      expect(isGradeOfferedBySession(sundayAdultsSessionGrades, "7-1")).toBe(false);
      expect(isGradeOfferedBySession(sundayAdultsSessionGrades, "ሰባተኛ ክፍል ጥዋት")).toBe(false);
      expect(isGradeOfferedBySession(sundayAdultsSessionGrades, "ስምንተኛ ክፍል ቅዳሜ")).toBe(false);
      expect(isGradeOfferedBySession(sundayAdultsSessionGrades, "8-1")).toBe(false);
    });

    it("preserves backward compatibility for legacy unstreamed sessions (e.g. ['5', '6', '7'])", () => {
      const legacyGrades = ["5", "6", "7"];
      expect(isGradeOfferedBySession(legacyGrades, "7")).toBe(true);
      expect(isGradeOfferedBySession(legacyGrades, "ሰባተኛ ክፍል ከሰዓት")).toBe(true);
      expect(isGradeOfferedBySession(legacyGrades, "ሰባተኛ ክፍል ጥዋት")).toBe(true);
    });
  });

  // =========================================================================
  // 4. API SERVER-SIDE BODY VALIDATION (validateStudentCreationBody)
  // =========================================================================
  describe("4. Body Validation & Conditional Fields (validateStudentCreationBody)", () => {
    const baseValid = {
      Unique_ID: "STU-001",
      First_Name: "አበበ",
      Father_Name: "ከበደ",
      Academic_Year: currentYear,
      Grade: "አምስተኛ ክፍል",
    };

    it("requires base core fields", () => {
      expect(validateStudentCreationBody(null)).toBe("Request body is required");
      expect(validateStudentCreationBody({ ...baseValid, Unique_ID: undefined })).toBe("Unique_ID is required");
      expect(validateStudentCreationBody({ ...baseValid, First_Name: undefined })).toBe("First_Name is required");
      expect(validateStudentCreationBody({ ...baseValid, Father_Name: undefined })).toBe("Father_Name is required");
      expect(validateStudentCreationBody({ ...baseValid, Academic_Year: undefined })).toBe("Academic_Year is required");
      expect(validateStudentCreationBody({ ...baseValid, Grade: undefined })).toBe("Grade is required");
    });

    it("allows forward slashes in Christian names and rejects other invalid characters", () => {
      expect(
        validateStudentCreationBody({
          ...baseValid,
          Christian_Name: "ማርያም/ሚካኤል",
        }),
      ).toBeNull();
      expect(
        validateStudentCreationBody({
          ...baseValid,
          Christian_Name: "ማርያም@ሚካኤል",
        }),
      ).toBe(
        "Christian_Name may contain letters, spaces, and forward slashes only.",
      );
    });

    describe("Conditional Occupation: Student", () => {
      it("requires Class and School when Occupation is Student", () => {
        const studentNoClass = {
          ...baseValid,
          Occupation: "Student",
          School: "መሪ",
        };
        expect(validateStudentCreationBody(studentNoClass)).toBe("Class is required for students");

        const studentNoSchool = {
          ...baseValid,
          Occupation: "Student",
          Class: "Grade 5",
        };
        expect(validateStudentCreationBody(studentNoSchool)).toBe("School is required for students");
      });

      it("requires School_Other when School is 'Other'", () => {
        const studentOtherNoText = {
          ...baseValid,
          Occupation: "Student",
          Class: "Grade 5",
          School: "Other",
        };
        expect(validateStudentCreationBody(studentOtherNoText)).toBe(
          "School_Other is required when School is 'Other'",
        );

        const studentOtherValid = {
          ...baseValid,
          Occupation: "Student",
          Class: "Grade 5",
          School: "Other",
          School_Other: "ተክለሃይማኖት ት/ቤት",
        };
        expect(validateStudentCreationBody(studentOtherValid)).toBeNull();
      });

      it("passes when valid school from canonical schools list is provided", () => {
        const studentValid = {
          ...baseValid,
          Occupation: "Student",
          Class: "Grade 5",
          School: schools[0].value, // "ሀና"
        };
        expect(validateStudentCreationBody(studentValid)).toBeNull();
      });
    });

    describe("Conditional Occupation: Worker", () => {
      it("requires Educational_Background and Place_of_Work when Occupation is Worker", () => {
        const workerNoEdu = {
          ...baseValid,
          Occupation: "Worker",
          Place_of_Work: "Government",
        };
        expect(validateStudentCreationBody(workerNoEdu)).toBe("Educational_Background is required for workers");

        const workerNoWork = {
          ...baseValid,
          Occupation: "Worker",
          Educational_Background: "ድግሪ",
        };
        expect(validateStudentCreationBody(workerNoWork)).toBe("Place_of_Work is required for workers");

        const workerValid = {
          ...baseValid,
          Occupation: "Worker",
          Educational_Background: "ድግሪ",
          Place_of_Work: "Government",
        };
        expect(validateStudentCreationBody(workerValid)).toBeNull();
      });
    });

    describe("Address Validation", () => {
      it("requires Address_Other when Address is 'Other'", () => {
        const addressOtherMissing = {
          ...baseValid,
          Address: "Other",
        };
        expect(validateStudentCreationBody(addressOtherMissing)).toBe(
          "Address_Other is required when Address is 'Other'",
        );

        const addressOtherValid = {
          ...baseValid,
          Address: "Other",
          Address_Other: "ገርጂ አካባቢ",
        };
        expect(validateStudentCreationBody(addressOtherValid)).toBeNull();
      });

      it("accepts canonical addresses from list and free-text addresses", () => {
        const canonicalAddr = {
          ...baseValid,
          Address: addresses[0].value,
        };
        expect(validateStudentCreationBody(canonicalAddr)).toBeNull();

        const freeTextAddr = {
          ...baseValid,
          Address: "Bole Medhanealem Area",
        };
        expect(validateStudentCreationBody(freeTextAddr)).toBeNull();
      });
    });
  });

  // =========================================================================
  // 5. SERVER-SIDE ENFORCEMENT IN REGISTRATION (ensureStudentCreationAllowed)
  // =========================================================================
  describe("5. Registration Authorization & Category Validation (ensureStudentCreationAllowed)", () => {
    function buildMockDb(sessionDoc: any) {
      return {
        collection: (name: string) => {
          if (name === "category_periods") {
            return {
              findOne: jest.fn().mockResolvedValue({
                classification: "Regular",
                academicYear: currentYear,
                isActive: true,
                startDate: "2020-01-01",
                endDate: "2030-01-01",
                registrationClosedDate: "2030-02-01",
              }),
            };
          }
          if (name === "class_sessions") {
            return {
              findOne: jest.fn().mockResolvedValue(sessionDoc),
            };
          }
          if (name === "students") {
            return {
              findOne: jest.fn().mockResolvedValue(null),
            };
          }
          return { findOne: jest.fn().mockResolvedValue(null) };
        },
      } as unknown as Db;
    }

    const satSessionId = new ObjectId();
    const satSessionDoc = {
      _id: satSessionId,
      name: "Saturday Afternoon Children",
      nameAmharic: "ከሰዓት ህጻናት",
      academicYear: currentYear,
      classification: "Regular",
      isActive: true,
      grades: [
        "አምስተኛ ክፍል",
        "ስድስተኛ ክፍል",
        "ሰባተኛ ክፍል ቅዳሜ",
        "ስምንተኛ ክፍል ቅዳሜ",
        "5",
        "6",
        "7-1",
        "8-1",
      ],
    };

    const sunSessionId = new ObjectId();
    const sunSessionDoc = {
      _id: sunSessionId,
      name: "Sunday Afternoon Adults",
      nameAmharic: "ከሰዓት አዋቂ",
      academicYear: currentYear,
      classification: "Regular",
      isActive: true,
      grades: [
        "ሰባተኛ ክፍል እሁድ",
        "ስምንተኛ ክፍል እሁድ",
        "ዘጠነኛ ክፍል",
        "አስረኛ ክፍል",
        "አስራ አንደኛ ክፍል",
        "አስራ ሁለተኛ ክፍል",
        "7-2",
        "8-2",
        "9",
        "10",
        "11",
        "12",
      ],
    };

    it("allows all 4 valid grades for Saturday Afternoon Children session", async () => {
      const db = buildMockDb(satSessionDoc);
      const allowedGrades = ["አምስተኛ ክፍል", "ስድስተኛ ክፍል", "ሰባተኛ ክፍል ቅዳሜ", "ስምንተኛ ክፍል ቅዳሜ"];

      for (const grade of allowedGrades) {
        const res = await ensureStudentCreationAllowed({
          db,
          body: {
            First_Name: "ዮናስ",
            Father_Name: "ተስፋዬ",
            Mothers_Name: "አበባ",
            Sex: "Male",
            Academic_Year: currentYear,
            Classification: "Regular",
            Grade: grade,
            classSessionId: satSessionId.toHexString(),
          } as any,
          userRole: "Super Admin",
          isNewStudent: true,
        });
        expect(res.ok).toBe(true);
      }
    });

    it("rejects Sunday/Adult grades in Saturday Afternoon Children session with HTTP 400", async () => {
      const db = buildMockDb(satSessionDoc);
      const invalidGrades = ["ሰባተኛ ክፍል እሁድ", "ስምንተኛ ክፍል እሁድ", "ዘጠነኛ ክፍል", "አስረኛ ክፍል"];

      for (const grade of invalidGrades) {
        const res = await ensureStudentCreationAllowed({
          db,
          body: {
            First_Name: "ዮናስ",
            Father_Name: "ተስፋዬ",
            Mothers_Name: "አበባ",
            Sex: "Male",
            Academic_Year: currentYear,
            Classification: "Regular",
            Grade: grade,
            classSessionId: satSessionId.toHexString(),
          } as any,
          userRole: "Super Admin",
          isNewStudent: true,
        });
        expect(res.ok).toBe(false);
        expect(res.status).toBe(400);
      }
    });

    it("allows all 6 valid grades for Sunday Afternoon Adults session", async () => {
      const db = buildMockDb(sunSessionDoc);
      const allowedGrades = [
        "ሰባተኛ ክፍል እሁድ",
        "ስምንተኛ ክፍል እሁድ",
        "ዘጠነኛ ክፍል",
        "አስረኛ ክፍል",
        "አስራ አንደኛ ክፍል",
        "አስራ ሁለተኛ ክፍል",
      ];

      for (const grade of allowedGrades) {
        const res = await ensureStudentCreationAllowed({
          db,
          body: {
            First_Name: "ሄኖክ",
            Father_Name: "ግርማ",
            Mothers_Name: "ሮማን",
            Sex: "Male",
            Academic_Year: currentYear,
            Classification: "Regular",
            Grade: grade,
            classSessionId: sunSessionId.toHexString(),
          } as any,
          userRole: "Super Admin",
          isNewStudent: true,
        });
        expect(res.ok).toBe(true);
      }
    });

    it("rejects Saturday/Children grades in Sunday Afternoon Adults session with HTTP 400", async () => {
      const db = buildMockDb(sunSessionDoc);
      const invalidGrades = ["ሰባተኛ ክፍል ቅዳሜ", "ስምንተኛ ክፍል ቅዳሜ", "አምስተኛ ክፍል", "ስድስተኛ ክፍል"];

      for (const grade of invalidGrades) {
        const res = await ensureStudentCreationAllowed({
          db,
          body: {
            First_Name: "ሄኖክ",
            Father_Name: "ግርማ",
            Mothers_Name: "ሮማን",
            Sex: "Male",
            Academic_Year: currentYear,
            Classification: "Regular",
            Grade: grade,
            classSessionId: sunSessionId.toHexString(),
          } as any,
          userRole: "Super Admin",
          isNewStudent: true,
        });
        expect(res.ok).toBe(false);
        expect(res.status).toBe(400);
      }
    });
  });

  // =========================================================================
  // 6. UNIQUE_ID STREAM GENERATION
  // =========================================================================
  describe("6. Unique_ID Stream Generation Consistency", () => {
    function generateStreamIdentifier(grade: string): string {
      const resolved = resolveGradeIdentity(grade);
      const gradeNum = String(
        resolved.gradeNumber >= 0 ? resolved.gradeNumber : getGradeNumberByName(grade) || 1
      ).padStart(2, "0");

      if (resolved.stream) {
        return `${gradeNum}-${resolved.stream.split("-")[1]}`;
      }
      return gradeNum;
    }

    it("generates correct '07-1' stream identifier for Grade 7-1 variants", () => {
      expect(generateStreamIdentifier("ሰባተኛ ክፍል ቅዳሜ")).toBe("07-1");
      expect(generateStreamIdentifier("ሰባተኛ ክፍል ጥዋት")).toBe("07-1");
      expect(generateStreamIdentifier("7-1")).toBe("07-1");
    });

    it("generates correct '07-2' stream identifier for Grade 7-2 variants", () => {
      expect(generateStreamIdentifier("ሰባተኛ ክፍል እሁድ")).toBe("07-2");
      expect(generateStreamIdentifier("ሰባተኛ ክፍል ከሰዓት")).toBe("07-2");
      expect(generateStreamIdentifier("7-2")).toBe("07-2");
    });

    it("generates correct '08-1' stream identifier for Grade 8-1 variants", () => {
      expect(generateStreamIdentifier("ስምንተኛ ክፍል ቅዳሜ")).toBe("08-1");
      expect(generateStreamIdentifier("ስምንተኛ ክፍል ጥዋት")).toBe("08-1");
      expect(generateStreamIdentifier("8-1")).toBe("08-1");
    });

    it("generates correct '08-2' stream identifier for Grade 8-2 variants", () => {
      expect(generateStreamIdentifier("ስምንተኛ ክፍል እሁድ")).toBe("08-2");
      expect(generateStreamIdentifier("ስምንተኛ ክፍል ከሰዓት")).toBe("08-2");
      expect(generateStreamIdentifier("8-2")).toBe("08-2");
    });

    it("generates standard two-digit grade numbers for non-streamed grades", () => {
      expect(generateStreamIdentifier("አምስተኛ ክፍል")).toBe("05");
      expect(generateStreamIdentifier("ስድስተኛ ክፍል")).toBe("06");
      expect(generateStreamIdentifier("ዘጠነኛ ክፍል")).toBe("09");
      expect(generateStreamIdentifier("አስረኛ ክፍል")).toBe("10");
      expect(generateStreamIdentifier("አስራ አንደኛ ክፍል")).toBe("11");
      expect(generateStreamIdentifier("አስራ ሁለተኛ ክፍል")).toBe("12");
    });
  });
});
