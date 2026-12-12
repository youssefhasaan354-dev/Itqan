/**
 * RFC-4180 CSV serializer with formula-injection neutralization.
 * Prefixes cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a leading
 * single quote `'` so spreadsheet apps never evaluate exported cells as formulas.
 */

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;

export function neutralizeCsvFormula(rawValue: string): string {
  if (!rawValue) return "";
  if (FORMULA_TRIGGER_RE.test(rawValue)) {
    return `'${rawValue}`;
  }
  return rawValue;
}

export function formatCsvCell(
  value: string | number | boolean | null | undefined
): string {
  if (value === null || value === undefined) return "";
  const neutralized = neutralizeCsvFormula(String(value));
  const mustQuote =
    neutralized.includes(",") ||
    neutralized.includes('"') ||
    neutralized.includes("\n") ||
    neutralized.includes("\r") ||
    neutralized.startsWith("'");

  if (!mustQuote) return neutralized;
  return `"${neutralized.replaceAll('"', '""')}"`;
}

export function buildCsvDocument(
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): string {
  const headerLine = headers.map((h) => formatCsvCell(h)).join(",");
  const bodyLines = rows.map((row) =>
    row.map((cell) => formatCsvCell(cell)).join(",")
  );
  // Prepend UTF-8 BOM so Arabic headers and cells open cleanly in Excel
  return `\uFEFF${[headerLine, ...bodyLines].join("\r\n")}`;
}
