// CSV helpers. Export values are neutralized against spreadsheet formula injection.

const FORMULA_PREFIXES = new Set(["=", "+", "-", "@", "\t", "\r"]);

/** Prefix values that a spreadsheet could execute as a formula with a single quote. */
export function sanitizeCsvValue(value: string | number): string {
  const s = String(value ?? "");
  return s.length > 0 && FORMULA_PREFIXES.has(s[0]) ? `'${s}` : s;
}

/** Escape a value for a CSV cell, after neutralizing formula injection. */
export function csvCell(value: string | number): string {
  const s = sanitizeCsvValue(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
