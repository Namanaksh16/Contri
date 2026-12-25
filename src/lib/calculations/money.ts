// Money helpers. All amounts are integer minor units (paise for INR).

export class FinancialError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "FinancialError";
  }
}

export function assertMinor(value: number, label = "amount"): void {
  if (!Number.isSafeInteger(value)) {
    throw new FinancialError("INVALID_AMOUNT", `The ${label} must be an integer number of minor units.`);
  }
}

export function toMinor(major: number): number {
  return Math.round(major * 100);
}

/** Parse a human amount like "1,25,000", "₹2500.50", "2500" into minor units without float math. */
export function parseAmountToMinor(input: string | number): number {
  if (typeof input === "number") {
    if (!Number.isFinite(input) || input < 0) throw new FinancialError("INVALID_AMOUNT", "Enter a valid amount.");
    return Math.round(input * 100);
  }
  const raw = input.trim().replace(/[₹$€£,\s]/g, "");
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw);
  if (!m) throw new FinancialError("INVALID_AMOUNT", "Enter a valid amount.");
  const whole = Number(m[1]);
  const frac = Number((m[2] ?? "").padEnd(2, "0"));
  return whole * 100 + frac;
}

export function minorToMajor(minor: number): number {
  return minor / 100;
}

export function formatMoney(
  minor: number,
  currency = "INR",
  opts: { style?: "symbol" | "code"; signed?: boolean; regional?: boolean } = {},
): string {
  const { style = "symbol", signed = false, regional = true } = opts;
  const abs = Math.abs(minor);
  let fmt: Intl.NumberFormat;
  try {
    fmt = new Intl.NumberFormat(regional ? "en-IN" : "en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      currencyDisplay: style === "code" ? "code" : "symbol",
    });
  } catch {
    fmt = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  const hasFraction = abs % 100 !== 0;
  let out: string;
  try {
    out = new Intl.NumberFormat(regional ? "en-IN" : "en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: 2,
      currencyDisplay: style === "code" ? "code" : "symbol",
    }).format(abs / 100);
  } catch {
    out = fmt.format(abs / 100);
  }
  if (minor < 0) return `-${out}`;
  if (signed && minor > 0) return `+${out}`;
  return out;
}

export const CURRENCIES = [
  { code: "INR", symbol: "₹", name: "Indian Rupee" },
  { code: "USD", symbol: "$", name: "US Dollar" },
  { code: "EUR", symbol: "€", name: "Euro" },
  { code: "GBP", symbol: "£", name: "British Pound" },
  { code: "AED", symbol: "د.إ", name: "UAE Dirham" },
  { code: "SGD", symbol: "S$", name: "Singapore Dollar" },
  { code: "THB", symbol: "฿", name: "Thai Baht" },
  { code: "JPY", symbol: "¥", name: "Japanese Yen" },
] as const;
