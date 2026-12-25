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

const ALL_WORDS = /\b(everyone|everybody|all|sabke liye|sabke|sab log|sablo|all of us)\b/;
const SELF_WORDS = /\b(himself|herself|myself|khud|apne liye)\b/;
const AMOUNT_RE = /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)/;

function titleCase(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findMembers(segment: string, members: QuickMember[]): string[] {
  const lower = segment.toLowerCase();
  const sorted = [...members].sort((a, b) => b.name.length - a.name.length);
  const found: { id: string; index: number }[] = [];
  for (const m of sorted) {
    const name = m.name.trim().toLowerCase();
    if (!name) continue;
    const re = new RegExp(`(^|[^a-z0-9])${escapeRe(name)}([^a-z0-9]|$)`, "i");
    const hit = re.exec(lower);
    if (hit && !found.some((f) => f.id === m.id)) {
      found.push({ id: m.id, index: hit.index });
    }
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

  // Amount
  let amountMinor: number | null = null;
  let amountRange: [number, number] = [0, 0];
  const am = AMOUNT_RE.exec(raw);
  if (am) {
    try {
      amountMinor = parseAmountToMinor(am[1].replace(/,/g, ""));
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
  let payerSplitEqually = true;
  const meFirst = members.find((m) => m.id === currentMemberId);
  const paidByMatch = /paid\s+by\s+(.+?)(?:\s+equally)?$/i.exec(raw) ?? /paid\s+by\s+([a-z\s]+?)(?=\s+(?:for|split|equally|between)\b|$)/i.exec(raw);
  const neMatch = /\b([a-z]+)\s+ne\b/i.exec(lower);
  if (/^\s*(i|maine|main|me)\b/i.test(lower) || /\bi paid\b/i.test(lower)) {
    payerIds = meFirst ? [meFirst.id] : [];
  } else if (neMatch) {
    const word = neMatch[1].toLowerCase();
    if (["maine", "main", "me"].includes(word)) {
      payerIds = meFirst ? [meFirst.id] : [];
    } else {
      payerIds = findMembers(word, members);
    }
  } else if (paidByMatch) {
    payerIds = findMembers(paidByMatch[1], members);
  } else {
    const beforePaid = /^([a-z]+)\s+paid\b/i.exec(lower);
    if (beforePaid) payerIds = findMembers(beforePaid[1], members);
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
    const mein = /\bmein\b/i.exec(lower);
    const forIdx = lower.lastIndexOf(" for ");
    if (between) {
      segment = between[1];
    } else if (mein) {
      // Example: "Cab ka 600 Rahul aur Priya mein split karo"
      const startAt = amountRange[1] || 0;
      segment = lower.slice(startAt, mein.index);
    } else if (forIdx >= 0) {
      segment = lower.slice(forIdx + 5);
    }
    if (segment.includes("himself") || segment.includes("herself") || segment.includes("myself")) {
      participantIds.push(...payerIds.slice(0, 1));
    }
    for (const id of findMembers(segment, members)) {
      if (!participantIds.includes(id)) participantIds.push(id);
    }
    if (participantIds.length > 0) splitScope = "listed";
  }

  if (participantIds.length === 0) {
    participantIds = [...allMemberIds];
    splitScope = "all";
    if (!mentionsAll) warnings.push("No participants found, so I split it between everyone. Check this before saving.");
  }

  return {
    title: category.title,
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
