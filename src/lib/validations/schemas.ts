import { z } from "zod";

export const signupSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name.").max(60),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,20}$/, "Username must be 3-20 characters: letters, numbers or underscore."),
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  password: z.string().min(8, "Password must be at least 8 characters.").max(100),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  password: z.string().min(1, "Enter your password."),
});

export const memberInputSchema = z.object({
  displayName: z.string().trim().min(1, "Enter a name.").max(40),
  emoji: z.string().max(8).optional(),
  avatarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  nickname: z.string().max(40).optional(),
});

export const tripSettingsSchema = z.object({
  defaultEqualSplit: z.boolean().optional(),
  allowUnequalSplits: z.boolean().optional(),
  allowMembersAddExpenses: z.boolean().optional(),
  allowMembersEditOwn: z.boolean().optional(),
  gamesEnabled: z.boolean().optional(),
  achievementsEnabled: z.boolean().optional(),
  budgetAlerts: z.boolean().optional(),
  simplifiedSettlements: z.boolean().optional(),
  visibility: z.enum(["private", "invite"]).optional(),
  reminderFrequency: z.enum(["off", "daily", "weekly"]).optional(),
  pinnedPlan: z.string().max(160).optional(),
});

export const tripCreateSchema = z.object({
  name: z.string().trim().min(1, "Trip name is required.").max(80),
  destination: z.string().trim().max(80).default(""),
  description: z.string().trim().max(400).default(""),
  tripType: z.string().trim().max(30).default("Vacation"),
  emoji: z.string().max(8).default("🌴"),
  cover: z.string().max(40).default("beach"),
  baseCurrency: z.string().trim().toUpperCase().length(3).default("INR"),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  budgetMinor: z.number().int().nonnegative().default(0),
  plannedBudgetMinor: z.number().int().nonnegative().optional(),
  settings: tripSettingsSchema.optional(),
  members: z.array(memberInputSchema).max(50).optional(),
});

export const tripUpdateSchema = tripCreateSchema.partial().omit({ members: true }).extend({
  isPinned: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  status: z.enum(["upcoming", "active", "completed", "settled"]).optional(),
});

export const allocationSchema = z.object({
  memberId: z.string().min(1),
  amountMinor: z.number().int(),
});

export const expenseItemSchema = z.object({
  name: z.string().trim().min(1).max(80),
  amountMinor: z.number().int().positive(),
  memberIds: z.array(z.string().min(1)).min(1),
});

export const expenseInputSchema = z.object({
  title: z.string().trim().min(1, "Give the expense a title.").max(100),
  amountMinor: z.number().int().positive("Amount must be more than zero."),
  categoryName: z.string().trim().min(1).max(40).default("Miscellaneous"),
  categoryEmoji: z.string().max(8).default("📦"),
  splitMethod: z.enum(["equal", "exact", "percentage", "shares", "itemwise", "personal"]),
  paidBy: z.array(allocationSchema).min(1, "Select who paid."),
  splitBetween: z.array(z.string()).default([]),
  exactSplits: z.array(allocationSchema).optional(),
  percentages: z.array(z.object({ memberId: z.string(), percent: z.number() })).optional(),
  shares: z.array(z.object({ memberId: z.string(), shares: z.number().int() })).optional(),
  items: z.array(expenseItemSchema).optional(),
  taxMinor: z.number().int().nonnegative().optional(),
  tipMinor: z.number().int().nonnegative().optional(),
  discountMinor: z.number().int().nonnegative().optional(),
  notes: z.string().max(500).default(""),
  date: z.string().min(1),
  isPrivate: z.boolean().default(false),
  receiptName: z.string().max(120).nullable().optional(),
  idempotencyKey: z.string().max(120).optional(),
  editReason: z.string().trim().max(200).optional(),
});

export const expenseListQuerySchema = z.object({
  search: z.string().optional(),
  category: z.string().optional(),
  memberId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  minMinor: z.coerce.number().int().optional(),
  maxMinor: z.coerce.number().int().optional(),
  onlyMine: z.coerce.boolean().optional(),
  sort: z.enum(["newest", "oldest", "highest", "lowest"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const settlementInputSchema = z.object({
  fromMemberId: z.string().min(1),
  toMemberId: z.string().min(1),
  amountMinor: z.number().int().positive("Payment amount must be more than zero."),
  method: z.enum(["cash", "upi", "bank", "gpay", "phonepe", "paytm", "other"]),
  reference: z.string().max(80).optional().default(""),
  notes: z.string().max(300).optional().default(""),
  idempotencyKey: z.string().max(120).optional(),
});

export const quickParseSchema = z.object({
  text: z.string().trim().min(2, "Type what happened.").max(300),
});

export const gameResultSchema = z.object({
  gameType: z.string().min(1).max(40),
  title: z.string().min(1).max(80),
  winnerMemberId: z.string().min(1),
  detail: z.string().max(200).default(""),
});

export const preferencesSchema = z.object({
  fullName: z.string().trim().min(2).max(60).optional(),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,20}$/, "Invalid username.").optional(),
  bio: z.string().max(160).optional(),
  favoriteEmoji: z.string().max(8).optional(),
  defaultCurrency: z.string().length(3).optional(),
  theme: z.enum(["dark", "light"]).optional(),
  avatarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  upiId: z
    .string()
    .trim()
    .regex(/^[\w.\-]{2,}@[a-zA-Z]{2,}$/, "Enter a valid UPI ID like name@bank.")
    .or(z.literal(""))
    .nullable()
    .optional(),
});

export const reminderSchema = z.object({
  settlementId: z.string().min(1),
  personality: z.enum(["professional", "friendly", "funny", "genz", "desi", "custom"]),
  customMessage: z.string().max(300).optional(),
});

export const chatMessageSchema = z.object({
  content: z.string().trim().min(1, "Type a message.").max(2000),
});

export type ExpenseInput = z.infer<typeof expenseInputSchema>;
export type TripCreateInput = z.infer<typeof tripCreateSchema>;
export type MemberInput = z.infer<typeof memberInputSchema>;
