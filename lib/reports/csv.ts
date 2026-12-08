/** Pure CSV helpers (RFC 4180 + spreadsheet formula-injection guard). No server imports. */

/** A trusted pre-formatted value (our own money/number output) that bypasses the formula guard. */
export type CsvRaw = { raw: string };
export type CsvCell = string | number | CsvRaw | null | undefined;

/** Integer cents -> "1250.50" / "-12.00" using integer math (no float drift). */
export function centsToDecimal(cents: number): string {
  const rounded = Math.round(cents);
  const negative = rounded < 0;
  const abs = Math.abs(rounded);
  const whole = Math.floor(abs / 100);
  const fraction = abs % 100;
  return `${negative ? "-" : ""}${whole}.${String(fraction).padStart(2, "0")}`;
}

/** Convenience: money cell = { raw: centsToDecimal(cents) }. */
export function moneyCell(cents: number): CsvRaw {
  return { raw: centsToDecimal(cents) };
}

/** Formula-injection guard for TEXT: prefix a single quote when it starts with = + - @ TAB or CR. */
export function guardCell(value: string): string {
  if (value.length > 0 && "=+-@\t\r".includes(value.charAt(0))) return `'${value}`;
  return value;
}

function quoteIfNeeded(text: string): string {
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function formatCell(cell: CsvCell): string {
  if (cell === null || cell === undefined) return "";
  if (typeof cell === "string") return quoteIfNeeded(guardCell(cell));
  if (typeof cell === "number") return quoteIfNeeded(String(cell));
  return quoteIfNeeded(cell.raw);
}

/** RFC 4180 rows, CRLF line endings, UTF-8 BOM first. */
export function toCsv(header: string[], rows: CsvCell[][]): string {
  const lines = [header, ...rows].map((row) => row.map(formatCell).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}

/** ASCII-safe slug for filenames. */
export function asciiSlug(value: string, fallback: string): string {
  const slug = value
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .toLowerCase();
  return slug || fallback;
}
