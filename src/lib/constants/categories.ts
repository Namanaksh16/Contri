export interface CategoryDef {
  name: string;
  emoji: string;
  color: string;
  keywords: string[];
}

export const DEFAULT_CATEGORIES: CategoryDef[] = [
  { name: "Food & Drinks", emoji: "🍕", color: "#FF8FD8", keywords: ["dinner", "lunch", "food", "pizza", "burger", "restaurant", "meal", "party", "drinks", "beer", "snacks", "biryani"] },
  { name: "Accommodation", emoji: "🏨", color: "#8B5CF6", keywords: ["hotel", "resort", "stay", "hostel", "room", "airbnb", "accommodation", "villa", "homestay"] },
  { name: "Transportation", emoji: "🚕", color: "#4B8BFF", keywords: ["cab", "taxi", "auto", "uber", "ola", "scooter", "bike", "rental", "transport", "bus", "metro"] },
  { name: "Fuel", emoji: "⛽", color: "#C6FF3D", keywords: ["petrol", "fuel", "diesel", "cng", "gas"] },
  { name: "Flights", emoji: "✈️", color: "#4B8BFF", keywords: ["flight", "airfare", "airline", "plane", "airport"] },
  { name: "Train", emoji: "🚆", color: "#FF647C", keywords: ["train", "railway", "ticket train"] },
  { name: "Shopping", emoji: "🛍️", color: "#FF8FD8", keywords: ["shopping", "clothes", "souvenir", "gift", "market", "mall"] },
  { name: "Tickets", emoji: "🎟️", color: "#FF647C", keywords: ["ticket", "entry", "pass", "show"] },
  { name: "Entertainment", emoji: "🎮", color: "#C6FF3D", keywords: ["movie", "game", "water sports", "sports", "club", "concert", "activity", "activities", "adventure"] },
  { name: "Cafe", emoji: "☕", color: "#FF8FD8", keywords: ["coffee", "cafe", "tea", "bakery", "breakfast"] },
  { name: "Medical", emoji: "🏥", color: "#FF647C", keywords: ["medicine", "medical", "doctor", "hospital", "pharmacy", "first aid"] },
  { name: "Groceries", emoji: "🛒", color: "#C6FF3D", keywords: ["groceries", "grocery", "supermarket", "vegetables", "milk", "water bottle"] },
  { name: "Parking", emoji: "🅿️", color: "#4B8BFF", keywords: ["parking"] },
  { name: "Toll", emoji: "🛣️", color: "#8B5CF6", keywords: ["toll", "fastag"] },
  { name: "Miscellaneous", emoji: "📦", color: "#94A3B8", keywords: [] },
];

export const TRIP_TYPES = ["Vacation", "Road Trip", "College Trip", "Party", "Dinner", "Flatmates", "Event", "Other"] as const;

export const MEMBER_COLORS = [
  "#8B5CF6", "#FF8FD8", "#C6FF3D", "#4B8BFF", "#FF647C", "#FFB020", "#22D3EE", "#F97316", "#34D399", "#A78BFA",
];

export const AVATAR_EMOJIS = ["😎", "🚀", "🌴", "🦁", "🐸", "🦊", "🐼", "🐯", "🦄", "🐙", "🍕", "🎧", "🏄", "🧑‍🚀", "👻", "🤙"];

export const FUN_NICKNAMES = [
  "Budget Nawab", "Chai Boss", "Map Master", "Selfie King", "Snack Destroyer", "Late Latif", "Group Photographer",
  "Window-Seat Warrior", "Itinerary Machine", "DJ of the Trip", "Hisaab Guru", "Packing Pro", "Sunset Chaser", "The Planner",
];

export const EXPENSE_REACTIONS = ["😂", "😭", "💀", "❤️", "👍", "🤝", "🔥", "👀"];

export const COVER_OPTIONS: { id: string; label: string; emoji: string; gradient: string }[] = [
  { id: "beach", label: "Beach", emoji: "🌴", gradient: "linear-gradient(135deg,#4B8BFF 0%,#22D3EE 45%,#C6FF3D 100%)" },
  { id: "mountains", label: "Mountains", emoji: "🏔️", gradient: "linear-gradient(135deg,#8B5CF6 0%,#4B8BFF 55%,#F8F8FA 100%)" },
  { id: "city", label: "City", emoji: "🌃", gradient: "linear-gradient(135deg,#101014 0%,#8B5CF6 60%,#FF8FD8 100%)" },
  { id: "party", label: "Party", emoji: "🎉", gradient: "linear-gradient(135deg,#FF647C 0%,#FF8FD8 50%,#8B5CF6 100%)" },
  { id: "road", label: "Road Trip", emoji: "🛣️", gradient: "linear-gradient(135deg,#F97316 0%,#FF647C 50%,#8B5CF6 100%)" },
  { id: "camping", label: "Camping", emoji: "🏕️", gradient: "linear-gradient(135deg,#101014 0%,#34D399 60%,#C6FF3D 100%)" },
  { id: "food", label: "Food Run", emoji: "🍕", gradient: "linear-gradient(135deg,#FF647C 0%,#FFB020 60%,#C6FF3D 100%)" },
  { id: "dinner", label: "Dinner", emoji: "🍽️", gradient: "linear-gradient(135deg,#8B5CF6 0%,#FF8FD8 60%,#FF647C 100%)" },
];

export function coverGradient(cover: string): string {
  const found = COVER_OPTIONS.find((c) => c.id === cover);
  return found?.gradient ?? COVER_OPTIONS[0].gradient;
}

export function categoryByName(name: string): CategoryDef {
  return DEFAULT_CATEGORIES.find((c) => c.name === name) ?? DEFAULT_CATEGORIES[DEFAULT_CATEGORIES.length - 1];
}

export const PAYMENT_METHODS: { id: string; label: string; emoji: string }[] = [
  { id: "upi", label: "UPI", emoji: "📲" },
  { id: "gpay", label: "Google Pay", emoji: "🟢" },
  { id: "phonepe", label: "PhonePe", emoji: "🟣" },
  { id: "paytm", label: "Paytm", emoji: "🔵" },
  { id: "cash", label: "Cash", emoji: "💵" },
  { id: "bank", label: "Bank Transfer", emoji: "🏦" },
  { id: "other", label: "Other", emoji: "✨" },
];

export const LEVELS = [
  "Rookie Traveller", "Bill Splitter", "Expense Explorer", "Budget Boss", "Trip Manager",
  "Financial Ninja", "Settlement Wizard", "Contri Champion", "Travel Legend", "CEO of Hisab Kitab",
];

/** XP needed to reach each level (index 0 = level 1). */
export const LEVEL_THRESHOLDS = [0, 100, 250, 450, 700, 1000, 1400, 1900, 2500, 3200];

export function levelForXp(xp: number): { level: number; title: string; current: number; next: number; progress: number } {
  let level = 1;
  for (let i = LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
    if (xp >= LEVEL_THRESHOLDS[i]) {
      level = i + 1;
      break;
    }
  }
  const floor = LEVEL_THRESHOLDS[level - 1];
  const cap = level >= LEVEL_THRESHOLDS.length ? xp : LEVEL_THRESHOLDS[level];
  const progress = level >= LEVEL_THRESHOLDS.length ? 100 : Math.round(((xp - floor) / (cap - floor)) * 100);
  return { level, title: LEVELS[level - 1], current: xp - floor, next: Math.max(cap - xp, 0), progress };
}

export const DEFAULT_SETTINGS = {
  defaultEqualSplit: true,
  allowUnequalSplits: true,
  allowMembersAddExpenses: true,
  allowMembersEditOwn: true,
  gamesEnabled: true,
  achievementsEnabled: true,
  budgetAlerts: true,
  simplifiedSettlements: true,
  visibility: "invite" as const,
  reminderFrequency: "off" as const,
};
