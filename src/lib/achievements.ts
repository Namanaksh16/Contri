export type Rarity = "common" | "rare" | "epic" | "legendary" | "secret";

export interface AchievementDef {
  code: string;
  name: string;
  description: string;
  how: string;
  icon: string;
  rarity: Rarity;
  xp: number;
  secret?: boolean;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { code: "first_adventure", name: "First Adventure", description: "Create or join your first trip.", how: "Create or join a trip.", icon: "🎒", rarity: "common", xp: 25 },
  { code: "good_samaritan", name: "Good Samaritan", description: "Pay for a shared group expense.", how: "Pay for a shared expense.", icon: "🤝", rarity: "common", xp: 25 },
  { code: "the_accountant", name: "The Accountant", description: "Add 10 valid expenses.", how: "Add 10 expenses.", icon: "🧾", rarity: "rare", xp: 25 },
  { code: "speed_runner", name: "Speed Runner", description: "Complete a confirmed settlement within 10 minutes of receiving a settlement request.", how: "Confirm a payment within 10 minutes.", icon: "⚡", rarity: "rare", xp: 25 },
  { code: "the_mastermind", name: "The Mastermind", description: "Successfully organize 5 trips.", how: "Own 5 trips.", icon: "🧠", rarity: "epic", xp: 25 },
  { code: "receipt_collector", name: "Receipt Collector", description: "Upload receipts for 10 expenses.", how: "Attach receipts to 10 expenses.", icon: "📸", rarity: "rare", xp: 25 },
  { code: "debt_destroyer", name: "Debt Destroyer", description: "Complete 10 confirmed settlements.", how: "Confirm 10 settlements.", icon: "💸", rarity: "epic", xp: 25 },
  { code: "zero_balance_hero", name: "Zero Balance Hero", description: "Finish a trip with no outstanding balance.", how: "Be settled in a finished trip.", icon: "🏆", rarity: "epic", xp: 25 },
  { code: "globetrotter", name: "Globetrotter", description: "Participate in 10 trips.", how: "Take part in 10 trips.", icon: "🌍", rarity: "legendary", xp: 25 },
  { code: "the_organizer", name: "The Organizer", description: "Create a trip with 10 or more members.", how: "Create a trip with 10+ members.", icon: "👑", rarity: "epic", xp: 25 },
  { code: "budget_guardian", name: "Budget Guardian", description: "Complete a trip within the planned budget.", how: "Finish a trip under budget.", icon: "🛡️", rarity: "rare", xp: 25 },
  { code: "precision_master", name: "Precision Master", description: "Successfully complete an item-wise split.", how: "Save an item-wise split.", icon: "🎯", rarity: "rare", xp: 25 },
  { code: "game_night_champion", name: "Game Night Champion", description: "Win 5 mini-games.", how: "Win 5 games in the Fun Zone.", icon: "🎮", rarity: "epic", xp: 25 },
  { code: "peacekeeper", name: "Peacekeeper", description: "Participate in a trip where every member successfully settles their balance.", how: "Settle every balance in a trip.", icon: "🕊️", rarity: "legendary", xp: 25 },
  { code: "data_nerd", name: "Data Nerd", description: "Generate and download your first trip report.", how: "Download a trip report.", icon: "📊", rarity: "common", xp: 25 },
  { code: "consistency_king", name: "Consistency King", description: "Record expenses on 5 consecutive days of an active trip.", how: "Log expenses 5 days in a row.", icon: "🔥", rarity: "rare", xp: 25 },
  { code: "friendship_goals", name: "Friendship Goals", description: "Complete 5 fully settled trips with the same group of friends.", how: "Finish 5 settled trips with the same squad.", icon: "🏅", rarity: "legendary", xp: 25 },
  { code: "secret_chaos", name: "???", description: "A secret only true trip chaos can unlock.", how: "Some secrets stay secret.", icon: "🛸", rarity: "secret", xp: 25, secret: true },
];

export interface AchievementStats {
  trips: number;
  ownedTrips: number;
  expensesByUser: number;
  receiptsUploaded: number;
  settlementsConfirmedByUser: number;
  paidForShared: boolean;
  maxMembersInOwnedTrip: number;
  itemwiseSplits: number;
  gamesWon: number;
  underBudgetFinishedTrip: boolean;
  fullySettledTrip: boolean;
  zeroBalanceInFinishedTrip: boolean;
  fastestConfirmationSeconds: number | null;
  longestExpenseStreak: number;
  reportsDownloaded: number;
  settledTrips?: number;
  friendshipGroupTrips?: number;
}

export function evaluateAchievements(s: AchievementStats): string[] {
  const earned: string[] = [];
  const add = (code: string, cond: boolean) => {
    if (cond) earned.push(code);
  };
  add("first_adventure", s.trips >= 1);
  add("good_samaritan", s.paidForShared);
  add("the_accountant", s.expensesByUser >= 10);
  add("speed_runner", s.fastestConfirmationSeconds !== null && s.fastestConfirmationSeconds <= 600);
  add("the_mastermind", s.ownedTrips >= 5);
  add("receipt_collector", s.receiptsUploaded >= 10);
  add("debt_destroyer", s.settlementsConfirmedByUser >= 10);
  add("zero_balance_hero", s.zeroBalanceInFinishedTrip);
  add("globetrotter", s.trips >= 10);
  add("the_organizer", s.maxMembersInOwnedTrip >= 10);
  add("budget_guardian", s.underBudgetFinishedTrip);
  add("precision_master", s.itemwiseSplits >= 1);
  add("game_night_champion", s.gamesWon >= 5);
  add("peacekeeper", s.fullySettledTrip);
  add("data_nerd", s.reportsDownloaded >= 1);
  add("consistency_king", s.longestExpenseStreak >= 5);
  add("friendship_goals", (s.friendshipGroupTrips ?? 0) >= 5);
  add("secret_chaos", s.trips >= 3 && s.gamesWon >= 1 && s.expensesByUser >= 15);
  return earned;
}

export const RARITY_STYLE: Record<Rarity, { label: string; ring: string; chip: string }> = {
  common: { label: "Common", ring: "from-slate-300 to-slate-500", chip: "bg-slate-500/15 text-slate-300" },
  rare: { label: "Rare", ring: "from-sky-300 to-blue-600", chip: "bg-sky-500/15 text-sky-300" },
  epic: { label: "Epic", ring: "from-violet-400 to-purple-700", chip: "bg-violet-500/15 text-violet-300" },
  legendary: { label: "Legendary", ring: "from-amber-300 to-yellow-600", chip: "bg-amber-500/15 text-amber-300" },
  secret: { label: "Secret", ring: "from-fuchsia-400 via-cyan-300 to-lime-300", chip: "bg-fuchsia-500/15 text-fuchsia-300" },
};

export const XP_RULES = [
  { action: "Create a trip", xp: 20 },
  { action: "Join a trip", xp: 10 },
  { action: "Add a valid expense", xp: 5 },
  { action: "Upload a receipt", xp: 5 },
  { action: "Complete a settlement", xp: 15 },
  { action: "Finish a trip", xp: 50 },
  { action: "Stay within the trip budget", xp: 30 },
  { action: "Unlock an achievement", xp: 25 },
  { action: "Complete a mini-game", xp: 5 },
];
