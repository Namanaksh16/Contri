// Quick Contri 2.0: rule-based natural language expense parser (English + Hinglish).
// It only produces a preview. Nothing is saved until the user confirms.
import { parseAmountToMinor, FinancialError } from "@/lib/calculations/money";
import { splitEqual } from "@/lib/calculations/split-engine";
import { DEFAULT_CATEGORIES } from "@/lib/constants/categories";

export interface QuickMember {
  id: string;
  name: string;
}

export interface QuickPayerAllocation {
  memberId: string;
  amountMinor: number;
}

export type QuickConfidence = "high" | "medium" | "low";

export interface QuickContriPreview {
  title: string;
  amountMinor: number | null;
  categoryName: string;
  categoryEmoji: string;
  payerIds: string[];
  payerSplitEqually: boolean;
  /** Exact amount each payer paid. Empty when the amount is unknown. */
  payerAllocations: QuickPayerAllocation[];
  participantIds: string[];
  splitScope: "all" | "listed";
  /** ISO timestamp. Defaults to the current time. */
  date: string;
  /** True when the text used "each" with more than one payer. */
  paidEach: boolean;
  warnings: string[];
  ambiguousNames: string[];
  unresolved: string[];
  confidence: QuickConfidence;
}

export interface QuickContriParseOptions {
  /** Injectable clock for deterministic tests. */
  now?: Date;
}

export interface QuickImportDraft {
  raw: string;
  preview: QuickContriPreview;
}

const ALL_WORDS = /\b(everyone|everybody|all|sabke liye|sabke|sab log|sablo|sabme|sab me|sabhi|sabko|sab|all of us)\b/;
const EXCLUDE_RE = /\b(?:except|excluding|without|other than|not including|chhodkar|chhod kar|ke alawa|ko chhodkar|ko chhod kar|siwaye|bina)\b(.*)$/i;
const SELF_WORDS = /\b(himself|herself|myself|khud|apne liye|apne)\b/;
const ME_WORDS = /\b(i|me|myself|maine|main|mere)\b/i;
const AMOUNT_RE = /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(k\b)?\s*(?:\/-)?/i;
const EACH_WORDS = /\b(each|per person|per head|pp|pratyek)\b/i;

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

/** First names shared by two or more members cannot be resolved without guessing. */
function findAmbiguousNames(text: string, members: QuickMember[]): string[] {
  const lower = text.toLowerCase();
  const byFirst = new Map<string, QuickMember[]>();
  for (const m of members) {
    const first = m.name.trim().toLowerCase().split(/\s+/)[0] ?? "";
    if (first.length < 2) continue;
    byFirst.set(first, [...(byFirst.get(first) ?? []), m]);
  }
  const ambiguous: string[] = [];
  for (const [first, list] of byFirst) {
    if (list.length < 2) continue;
    const re = new RegExp(`(^|[^a-z0-9])${escapeRe(first)}([^a-z0-9]|$)`, "i");
    if (!re.test(lower)) continue;
    // A full-name mention resolves that member, so the first name is not ambiguous here.
    const fullNameUsed = list.some((m) => lower.includes(m.name.trim().toLowerCase()));
    if (!fullNameUsed) ambiguous.push(first);
  }
  return ambiguous;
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
    .replace(/\b(paid|pay|by|for|between|among|split|equally|with|ke|ka|ki|liye|diye|diya|kiya|karo|ne|mein|and|aur|everyone|everybody|all|sabke|sab|log|himself|herself|myself|me|i|maine|main|each|per|person|head|yesterday|today|kal|aaj|days?|ago)\b/gi, " ");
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

/** Resolve a relative date from the text. Returns the ISO date and an optional warning. */
export function parseQuickDate(text: string, now: Date = new Date()): { date: string; warning?: string } {
  const lower = text.toLowerCase();
  const make = (daysAgo: number) => {
    const d = new Date(now.getTime());
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - daysAgo);
    return d.toISOString();
  };
  if (/\bday before yesterday\b|\bparson\b/i.test(lower)) return { date: make(2) };
  if (/\byesterday\b/i.test(lower)) return { date: make(1) };
  if (/\btoday\b|\baaj\b/i.test(lower)) return { date: make(0) };
  const ago = /\b(\d{1,2})\s+(?:days?|din)\s+ago\b/i.exec(lower);
  if (ago) return { date: make(Math.min(365, Number(ago[1]))) };
  if (/\bkal\b/i.test(lower)) {
    return { date: make(1), warning: "“Kal” can mean yesterday or tomorrow. Check the date in the preview." };
  }
  const last = /\blast\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.exec(lower);
  if (last) {
    const names = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    const target = names.indexOf(last[1].toLowerCase());
    const d = new Date(now.getTime());
    d.setHours(12, 0, 0, 0);
    let diff = (d.getDay() - target + 7) % 7;
    if (diff === 0) diff = 7;
    return { date: make(diff) };
  }
  return { date: make(0) };
}

export function parseQuickContri(
  text: string,
  members: QuickMember[],
  currentMemberId: string,
  allMemberIds: string[],
  opts: QuickContriParseOptions = {},
): QuickContriPreview {
  const raw = text.trim();
  const lower = raw.toLowerCase();
  const warnings: string[] = [];
  const unresolved: string[] = [];
  const category = detectCategory(raw);
  const now = opts.now ?? new Date();
  const dateInfo = parseQuickDate(raw, now);
  if (dateInfo.warning) warnings.push(dateInfo.warning);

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

  const ambiguousNames = findAmbiguousNames(raw, members);
  if (ambiguousNames.length > 0) {
    warnings.push(`${ambiguousNames.join(" and ")} match more than one member. Pick the right people in the preview.`);
  }
  if (payerIds.length === 0) {
    unresolved.push("payer");
    warnings.push("I could not tell who paid. Pick a payer in the preview.");
  }

  // Multiple payers: "Rahul aur Priya ne 1000 each diye" means 1000 each, so the total is 2000.
  const paidEach = EACH_WORDS.test(lower) && payerIds.length > 1;
  if (paidEach && amountMinor !== null) {
    amountMinor = amountMinor * payerIds.length;
  }
  let payerAllocations: QuickPayerAllocation[] = [];
  if (amountMinor !== null && payerIds.length > 0) {
    if (paidEach) {
      const each = Math.floor(amountMinor / payerIds.length);
      const rem = amountMinor - each * payerIds.length;
      payerAllocations = payerIds.map((id, i) => ({ memberId: id, amountMinor: each + (i === 0 ? rem : 0) }));
    } else if (payerIds.length === 1) {
      payerAllocations = [{ memberId: payerIds[0], amountMinor }];
    } else {
      payerAllocations = splitEqual(amountMinor, payerIds).map((s) => ({ memberId: s.memberId, amountMinor: s.amountMinor }));
    }
  }
  if (amountMinor === null) unresolved.push("amount");

  // Participants & exclusions ("except ...", "excluding ...", "ke alawa ...")
  const excludeMatch = EXCLUDE_RE.exec(raw);
  const excludeIds = excludeMatch ? findMembers(excludeMatch[1], members, currentMemberId) : [];
  const rawWithoutExclude = excludeMatch ? raw.slice(0, excludeMatch.index).trim() : raw;
  const lowerWithoutExclude = rawWithoutExclude.toLowerCase();

  const mentionsAll = ALL_WORDS.test(lowerWithoutExclude) || /\ball\s+\d+\s*(?:members|friends|of us)?\b/.test(lowerWithoutExclude);
  let participantIds: string[] = [];
  let splitScope: "all" | "listed" = "all";
  let participantsExplicit = false;

  if (mentionsAll) {
    participantIds = allMemberIds.filter((id) => !excludeIds.includes(id));
    splitScope = excludeIds.length > 0 ? "listed" : "all";
    participantsExplicit = true;
  } else {
    let segment = "";
    const between = /\b(?:between|among)\b(.*)$/i.exec(rawWithoutExclude);
    const keLiye = /(.+?)\s+ke\s+liye\b/i.exec(lowerWithoutExclude);
    const mein = /\bmein\b/i.exec(lowerWithoutExclude);
    const withMatch = /\bsplit\s+with\b(.*)$/i.exec(rawWithoutExclude);
    const forIdx = lowerWithoutExclude.lastIndexOf(" for ");

    if (between) {
      segment = between[1];
    } else if (withMatch) {
      segment = withMatch[1];
    } else if (mein) {
      const startAt = amountRange[1] || 0;
      segment = lowerWithoutExclude.slice(startAt, mein.index);
    } else if (keLiye) {
      const startAt = amountRange[1] || 0;
      segment = lowerWithoutExclude.slice(startAt, keLiye.index + keLiye[1].length);
    } else if (forIdx >= 0) {
      segment = lowerWithoutExclude.slice(forIdx + 5);
    }

    if (SELF_WORDS.test(segment) || SELF_WORDS.test(lowerWithoutExclude)) {
      if (/\b(khud|apne liye|apne|myself)\b/i.test(lowerWithoutExclude) && currentMemberId) {
        participantIds.push(currentMemberId);
      } else if (payerIds.length > 0) {
        participantIds.push(payerIds[0]);
      }
    }

    for (const id of findMembers(segment, members, currentMemberId)) {
      if (!participantIds.includes(id)) participantIds.push(id);
    }
    if (excludeIds.length > 0) {
      if (participantIds.length === 0) {
        participantIds = allMemberIds.filter((id) => !excludeIds.includes(id));
      } else {
        participantIds = participantIds.filter((id) => !excludeIds.includes(id));
      }
    }
    if (participantIds.length > 0) {
      splitScope = "listed";
      participantsExplicit = true;
    }
  }

  if (participantIds.length === 0) {
    participantIds = [...allMemberIds];
    splitScope = "all";
    unresolved.push("participants");
    if (!mentionsAll) warnings.push("No participants found, so I split it between everyone. Check this before saving.");
  }

  const finalTitle = category.title === "Expense" ? extractFallbackTitle(raw, members) : category.title;

  const confidence: QuickConfidence =
    amountMinor === null || payerIds.length === 0
      ? "low"
      : !participantsExplicit || ambiguousNames.length > 0 || Boolean(dateInfo.warning)
        ? "medium"
        : "high";

  return {
    title: finalTitle,
    amountMinor,
    categoryName: category.name,
    categoryEmoji: category.emoji,
    payerIds,
    payerSplitEqually: true,
    payerAllocations,
    participantIds,
    splitScope,
    date: dateInfo.date,
    paidEach,
    warnings,
    ambiguousNames,
    unresolved,
    confidence,
  };
}

/**
 * Split a pasted group chat (WhatsApp or any chat) into separate editable drafts.
 * Lines that do not contain an amount or a payer are skipped. Nothing is saved.
 */
export function parseWhatsAppImport(
  text: string,
  members: QuickMember[],
  currentMemberId: string,
  allMemberIds: string[],
  opts: QuickContriParseOptions = {},
): QuickImportDraft[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) =>
      l
        // Strip common chat prefixes such as "[12/01/26, 9:15 pm] Rahul:" or "Rahul: "
        .replace(/^\s*\[[^\]]{4,40}\]\s*/, "")
        .replace(/^\s*[^:\n]{1,28}:\s+/, "")
        .replace(/^\s*[-•*]\s*/, "")
        .trim(),
    )
    .filter((l) => l.length >= 4 && /\d/.test(l));

  const drafts: QuickImportDraft[] = [];
  const seen = new Set<string>();
  for (const raw of lines.slice(0, 40)) {
    const key = raw.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const preview = parseQuickContri(raw, members, currentMemberId, allMemberIds, opts);
    if (preview.amountMinor === null && preview.payerIds.length === 0) continue;
    drafts.push({ raw, preview });
  }
  return drafts.slice(0, 30);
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
  "Rahul aur Priya ne 1000 each diye",
  "Yesterday Naman paid 4500 for the hotel",
  "500 cab only for me and Rahul",
];
