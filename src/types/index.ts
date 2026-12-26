// Shared domain types for Contri. All money is stored as integer minor units.

export type Role = "owner" | "admin" | "member" | "viewer";
export type TripStatus = "upcoming" | "active" | "completed" | "settled";
export type SplitMethod = "equal" | "exact" | "percentage" | "shares" | "itemwise" | "personal";
export type SettlementStatus = "pending" | "confirmed" | "rejected" | "cancelled";
export type PaymentMethod = "cash" | "upi" | "bank" | "gpay" | "phonepe" | "paytm" | "other";

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string | null;
  fullName: string;
  username: string;
  avatarColor: string;
  favoriteEmoji: string;
  defaultCurrency: string;
  bio: string;
  theme: "dark" | "light";
  upiId?: string | null;
  xp: number;
  isDemo: boolean;
  createdAt: string;
}

export interface SessionRecord {
  token: string;
  userId: string;
  createdAt: string;
}

export interface TripSettings {
  defaultEqualSplit: boolean;
  allowUnequalSplits: boolean;
  allowMembersAddExpenses: boolean;
  allowMembersEditOwn: boolean;
  gamesEnabled: boolean;
  achievementsEnabled: boolean;
  budgetAlerts: boolean;
  simplifiedSettlements: boolean;
  visibility: "private" | "invite";
  reminderFrequency: "off" | "daily" | "weekly";
}

export interface TripRecord {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  destination: string;
  tripType: string;
  emoji: string;
  cover: string;
  baseCurrency: string;
  startDate: string | null;
  endDate: string | null;
  budgetMinor: number;
  plannedBudgetMinor: number;
  status: TripStatus;
  isArchived: boolean;
  isPinned: boolean;
  settings: TripSettings;
  createdAt: string;
  updatedAt: string;
}

export interface TripMemberRecord {
  id: string;
  tripId: string;
  userId: string | null;
  displayName: string;
  avatarColor: string;
  emoji: string;
  role: Role;
  status: "active" | "inactive";
  isGuest: boolean;
  nickname?: string;
  upiId?: string | null;
  joinedAt: string;
}

export interface Allocation {
  memberId: string;
  amountMinor: number;
}

export interface ExpenseItemInput {
  name: string;
  amountMinor: number;
  memberIds: string[];
}

export type ExpenseAuditAction = "created" | "updated" | "deleted";

export interface ExpenseAuditChange {
  field: string;
  from: string;
  to: string;
}

export interface ExpenseAuditRecord {
  id: string;
  tripId: string;
  expenseId: string;
  action: ExpenseAuditAction;
  actorMemberId: string;
  at: string;
  reason?: string;
  changes: ExpenseAuditChange[];
}

export type DisputeStatus = "open" | "resolved";
export type DisputeKind = "question" | "correction";

export interface DisputeReply {
  id: string;
  authorMemberId: string;
  message: string;
  createdAt: string;
}

export interface ExpenseDisputeRecord {
  id: string;
  tripId: string;
  expenseId: string;
  raisedByMemberId: string;
  kind: DisputeKind;
  message: string;
  status: DisputeStatus;
  replies: DisputeReply[];
  resolution: string | null;
  resolvedByMemberId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseRecord {
  id: string;
  tripId: string;
  title: string;
  merchant?: string;
  amountMinor: number;
  currency: string;
  categoryEmoji: string;
  categoryName: string;
  splitMethod: SplitMethod;
  payers: Allocation[];
  splits: Allocation[];
  items?: ExpenseItemInput[];
  taxMinor?: number;
  discountMinor?: number;
  tipMinor?: number;
  notes: string;
  date: string;
  createdByMemberId: string;
  isPrivate: boolean;
  isHidden?: boolean;
  personalMemberId?: string | null;
  receiptName?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  idempotencyKey?: string;
}

export interface SettlementRecord {
  id: string;
  tripId: string;
  fromMemberId: string;
  toMemberId: string;
  amountMinor: number;
  currency: string;
  method: PaymentMethod;
  reference: string;
  status: SettlementStatus;
  recordedByMemberId: string;
  confirmedAt: string | null;
  rejectedAt: string | null;
  createdAt: string;
  idempotencyKey?: string;
}

export interface ActivityRecord {
  id: string;
  tripId: string;
  type: string;
  actorMemberId: string | null;
  text: string;
  emoji: string;
  createdAt: string;
}

export interface GameResultRecord {
  id: string;
  tripId: string;
  gameType: string;
  title: string;
  winnerMemberId: string;
  detail: string;
  createdAt: string;
}

export interface UnlockedAchievement {
  userId: string;
  code: string;
  tripId: string | null;
  unlockedAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  tripId: string | null;
  title: string;
  message: string;
  emoji: string;
  isRead: boolean;
  createdAt: string;
}

export interface ReminderRecord {
  id: string;
  tripId: string;
  senderMemberId: string;
  receiverMemberId: string;
  amountMinor: number;
  personality: string;
  message: string;
  createdAt: string;
}

export interface XpEventRecord {
  id: string;
  userId: string;
  key: string;
  amount: number;
  createdAt: string;
}

export interface ChatReactionSummary {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

export interface ChatPollOption {
  id: string;
  label: string;
  votes: number;
  votedByMe: boolean;
}

export interface ChatMessageRecord {
  id: string;
  tripId: string;
  authorMemberId: string;
  content: string;
  kind?: "text" | "poll" | "location" | "expense";
  replyToId?: string | null;
  replyPreview?: { authorName: string; content: string } | null;
  reactions?: ChatReactionSummary[];
  poll?: { question: string; options: ChatPollOption[] } | null;
  location?: { lat: number; lng: number; label?: string } | null;
  expense?: { expenseId: string; title: string; totalMinor: number; perPersonMinor: number; currency: string } | null;
  createdAt: string;
}

export interface PushSubscriptionRecord {
  id: string;
  userId: string;
  endpoint: string;
  subscriptionData: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  };
  deviceLabel: string;
  createdAt: string;
}

export interface PushPreferencesRecord {
  tripUpdates: boolean;
  funNudges: boolean;
  lastNudgeIndex?: number;
  nudgeTimestamps?: string[];
}

export interface QuickCaptureRecord {
  id: string;
  tripId: string;
  senderMemberId: string;
  caption: string;
  storagePath: string;
  createdAt: string;
  undoUntil: string;
  expiresAt: string;
  viewedBy: string[];
  notified: boolean;
}

export interface ExpenseCommentRecord {
  id: string;
  tripId: string;
  expenseId: string;
  authorMemberId: string;
  content: string;
  createdAt: string;
}

export interface ExpenseReactionRecord {
  id: string;
  tripId: string;
  expenseId: string;
  memberId: string;
  emoji: string;
}

export interface DbShape {
  xpEvents: XpEventRecord[];
  users: UserRecord[];
  sessions: SessionRecord[];
  trips: TripRecord[];
  members: TripMemberRecord[];
  expenses: ExpenseRecord[];
  settlements: SettlementRecord[];
  messages?: ChatMessageRecord[];
  pushSubscriptions?: PushSubscriptionRecord[];
  pushPreferences?: Record<string, PushPreferencesRecord>;
  expenseComments?: ExpenseCommentRecord[];
  expenseReactions?: ExpenseReactionRecord[];
  activities: ActivityRecord[];
  games: GameResultRecord[];
  achievements: UnlockedAchievement[];
  notifications: NotificationRecord[];
  reminders: ReminderRecord[];
  expenseAudits?: ExpenseAuditRecord[];
  expenseDisputes?: ExpenseDisputeRecord[];
}
