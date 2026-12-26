// Quick Contri: rule-based natural language expense parser (English + Hinglish).
// It only produces a preview. Nothing is saved until the user confirms.
import { parseAmountToMinor, FinancialError } from "@/lib/calculations/money";
import { DEFAULT_CATEGORIES } from "@/lib/constants/categories";

export interface QuickMember {
  id: string;
  name: string;
}

export interface QuickContriPreview {
  title: string;
  amountMinor: number | null;
  categoryName: string;
  categoryEmoji: string;
  payerIds: string[];
  payerSplitEqually: boolean;
  participantIds: string[];
  splitScope: "all" | "listed";
  warnings: string[];
}

const ALL_WORDS = /\b(everyone|everybody|all|sabke liye|sabke|sab log|sablo|sab|all of us)\b/;
const SELF_WORDS = /\b(himself|herself|myself|khud|apne liye|apne)\b/;
const ME_WORDS = /\b(i|me|myself|maine|main|mere)\b/i;
const AMOUNT_RE = /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(k\b)?\s*(?:\/-)?/i;

function titleCase(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findMembers(segment: string, members: QuickMember[], currentMemberId?: string): string[] {
  const lower = segment.toLowerCase();
  const sorted = [...members].sort((a, b) => b.name.length - a.name.length);
  const found: { id: string; index: number }[] = [];

  // 1. Match full display names
  for (const m of sorted) {
    const name = m.name.trim().toLowerCase();
    if (!name) continue;
    const re = new RegExp(`(^|[^a-z0-9])${escapeRe(name)}([^a-z0-9]|$)`, "i");
    const hit = re.exec(lower);
    if (hit && !found.some((f) => f.id === m.id)) {
      found.push({ id: m.id, index: hit.index });
    }
  }

  // 2. Match unique first names (e.g. "Naksh" -> "Naksh Telawane")
  const firstNameCounts = new Map<string, number>();
  for (const m of members) {
    const first = m.name.trim().toLowerCase().split(/\s+/)[0] ?? "";
    if (first.length >= 2) firstNameCounts.set(first, (firstNameCounts.get(first) ?? 0) + 1);
  }
  for (const m of members) {
    if (found.some((f) => f.id === m.id)) continue;
    const first = m.name.trim().toLowerCase().split(/\s+/)[0] ?? "";
    if (first.length < 2 || firstNameCounts.get(first) !== 1) continue;
    const re = new RegExp(`(^|[^a-z0-9])${escapeRe(first)}([^a-z0-9]|$)`, "i");
    const hit = re.exec(lower);
    if (hit) found.push({ id: m.id, index: hit.index });
  }

  // 3. Match "me" / "myself" / "mere" if currentMemberId is provided
  if (currentMemberId && !found.some((f) => f.id === currentMemberId)) {
    const meHit = /\b(me|myself|mere)\b/i.exec(lower);
    if (meHit) found.push({ id: currentMemberId, index: meHit.index });
  }

  return found.sort((a, b) => a.index - b.index).map((f) => f.id);
}

function detectCategory(text: string): { name: string; emoji: string; title: string } {
  const lower = text.toLowerCase();
  let best: { name: string; emoji: string; title: string; length: number } | null = null;
  for (const cat of DEFAULT_CATEGORIES) {
    for (const kw of cat.keywords) {
      const re = new RegExp(`(^|[^a-z])${escapeRe(kw)}([^a-z]|$)`, "i");
      if (re.test(lower) && (!best || kw.length > best.length)) {
        best = { name: cat.name, emoji: cat.emoji, title: titleCase(kw), length: kw.length };
      }
    }
  }
  if (best) return { name: best.name, emoji: best.emoji, title: best.title };
  return { name: "Miscellaneous", emoji: "📦", title: "Expense" };
}

function extractFallbackTitle(raw: string, members: QuickMember[]): string {
  let cleaned = raw
    .replace(AMOUNT_RE, " ")
    .replace(/\b(paid|pay|by|for|between|among|split|equally|with|ke|ka|ki|liye|diye|diya|kiya|karo|ne|mein|and|aur|everyone|everybody|all|sabke|sab|log|himself|herself|myself|me|i|maine|main)\b/gi, " ");
  for (const m of members) {
    const parts = m.name.trim().split(/\s+/);
    for (const part of [m.name.trim(), ...parts]) {
      if (part.length >= 2) {
        cleaned = cleaned.replace(new RegExp(`\\b${escapeRe(part)}\\b`, "gi"), " ");
      }
    }
  }
  cleaned = cleaned.replace(/[.,!?₹]/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return "Expense";
  return titleCase(cleaned.slice(0, 48));
}

export function parseQuickContri(
  text: string,
  members: QuickMember[],
  currentMemberId: string,
  allMemberIds: string[],
): QuickContriPreview {
  const raw = text.trim();
  const lower = raw.toLowerCase();
  const warnings: string[] = [];
  const category = detectCategory(raw);

  // Amount (supports ₹, Rs, INR, commas, decimals, and "k" suffix like 2k / 1.5k)
  let amountMinor: number | null = null;
  let amountRange: [number, number] = [0, 0];
  const am = AMOUNT_RE.exec(raw);
  if (am) {
    try {
      const numeric = Number(am[1].replace(/,/g, ""));
      const scaled = am[2] ? numeric * 1000 : numeric;
      amountMinor = parseAmountToMinor(String(scaled));
      amountRange = [am.index, am.index + am[0].length];
      if (amountMinor === 0) {
        amountMinor = null;
        warnings.push("The amount looks like zero. Enter an amount.");
      }
    } catch (e) {
      if (e instanceof FinancialError) warnings.push(e.message);
    }
  } else {
    warnings.push("I could not find an amount. Add something like 2500 or ₹2,500.");
  }

  // Payer
  let payerIds: string[] = [];
  const payerSplitEqually = true;
  const meFirst = members.find((m) => m.id === currentMemberId);

  const paidByMatch =
    /paid\s+by\s+(.+?)(?=\s+(?:for|split|equally|between|among|with)\b|$)/i.exec(raw) ??
    /paid\s+by\s+(.+?)(?:\s+equally)?$/i.exec(raw);
  const neMatch = /(.+?)\s+ne\b/i.exec(lower);
  const beforePaid = /^(.+?)\s+(?:paid|spent)\b/i.exec(lower);

  if (/^\s*(i|maine|main)\b/i.test(lower) || /\b(i|maine)\s+(?:paid|spent|diye|diya)\b/i.test(lower)) {
    payerIds = meFirst ? [meFirst.id] : [];
    // Also check if co-payers were listed alongside "I" (e.g. "I and Rahul paid")
    if (beforePaid && /\b(and|aur)\b/i.test(beforePaid[1])) {
      for (const id of findMembers(beforePaid[1], members, currentMemberId)) {
        if (!payerIds.includes(id)) payerIds.push(id);
      }
    }
  } else if (neMatch) {
    const seg = neMatch[1];
    if (ME_WORDS.test(seg) && !/\b(and|aur|,)\b/i.test(seg)) {
      payerIds = meFirst ? [meFirst.id] : [];
    } else {
      payerIds = findMembers(seg, members, currentMemberId);
    }
  } else if (paidByMatch) {
    payerIds = findMembers(paidByMatch[1], members, currentMemberId);
  } else if (beforePaid) {
    payerIds = findMembers(beforePaid[1], members, currentMemberId);
  }

  if (payerIds.length === 0) {
    warnings.push("I could not tell who paid. Pick a payer in the preview.");
  }

  // Participants
  const mentionsAll = ALL_WORDS.test(lower) || /\ball\s+\d+\s*(?:members|friends|of us)?\b/.test(lower);
  let participantIds: string[] = [];
  let splitScope: "all" | "listed" = "all";

  if (mentionsAll) {
    participantIds = [...allMemberIds];
  } else {
    let segment = "";
    const between = /\b(?:between|among)\b(.*)$/i.exec(raw);
    const keLiye = /(.+?)\s+ke\s+liye\b/i.exec(lower);
    const mein = /\bmein\b/i.exec(lower);
    const withMatch = /\bsplit\s+with\b(.*)$/i.exec(raw);
    const forIdx = lower.lastIndexOf(" for ");

    if (between) {
      segment = between[1];
    } else if (withMatch) {
      segment = withMatch[1];
    } else if (mein) {
      const startAt = amountRange[1] || 0;
      segment = lower.slice(startAt, mein.index);
    } else if (keLiye) {
      const startAt = amountRange[1] || 0;
      segment = lower.slice(startAt, keLiye.index + keLiye[1].length);
    } else if (forIdx >= 0) {
      segment = lower.slice(forIdx + 5);
    }

    if (SELF_WORDS.test(segment) || SELF_WORDS.test(lower)) {
      if (/\b(khud|apne liye|apne|myself)\b/i.test(lower) && currentMemberId) {
        participantIds.push(currentMemberId);
      } else if (payerIds.length > 0) {
        participantIds.push(payerIds[0]);
      }
    }

    for (const id of findMembers(segment, members, currentMemberId)) {
      if (!participantIds.includes(id)) participantIds.push(id);
    }
    if (participantIds.length > 0) splitScope = "listed";
  }

  if (participantIds.length === 0) {
    participantIds = [...allMemberIds];
    splitScope = "all";
    if (!mentionsAll) warnings.push("No participants found, so I split it between everyone. Check this before saving.");
  }

  const finalTitle = category.title === "Expense" ? extractFallbackTitle(raw, members) : category.title;

  return {
    title: finalTitle,
    amountMinor,
    categoryName: category.name,
    categoryEmoji: category.emoji,
    payerIds,
    payerSplitEqually,
    participantIds,
    splitScope,
    warnings,
  };
}

export const QUICK_CONTRI_EXAMPLES = [
  "Rahul paid 2500 for dinner for everyone.",
  "I paid 800 for petrol.",
  "Priya paid 1200 for pizza split between Aryan, Rahul and Priya.",
  "Hotel 8000 paid by Aryan and Rahul equally.",
  "Rohan paid 500 for a cab for himself and Ananya.",
  "Rahul ne 2000 dinner ke diye.",
  "Maine 500 petrol ke diye sabke liye.",
  "Aryan ne 1500 pay kiya food ka.",
  "Cab ka 600 Rahul aur Priya mein split karo.",
];
