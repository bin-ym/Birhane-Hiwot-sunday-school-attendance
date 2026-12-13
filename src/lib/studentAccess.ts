export function getStudentIdentifiers(token: Record<string, unknown>): string[] {
  return [token.studentId, token.uniqueId]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map((value) => value.trim());
}

export function ownsStudentRecord(
  token: Record<string, unknown>,
  ...identifiers: Array<string | null | undefined>
): boolean {
  const ownedIdentifiers = new Set(
    getStudentIdentifiers(token).map((identifier) => identifier.toLowerCase()),
  );
  return identifiers.some(
    (identifier) =>
      typeof identifier === "string" &&
      ownedIdentifiers.has(identifier.trim().toLowerCase()),
  );
}
