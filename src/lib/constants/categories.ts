export interface CategoryDef {
  name: string;
  emoji: string;
  color: string;
  keywords: string[];
}

export const DEFAULT_CATEGORIES: CategoryDef[] = [
  { name: "Food & Drinks", emoji: "🍕", color: "#A4552F", keywords: ["dinner", "lunch", "food", "pizza", "burger", "restaurant", "meal", "party", "drinks", "beer", "snacks", "biryani"] },
  { name: "Accommodation", emoji: "🏨", color: "#2F6B52", keywords: ["hotel", "resort", "stay", "hostel", "room", "airbnb", "accommodation", "villa", "homestay"] },
  { name: "Transportation", emoji: "🚕", color: "#2A6478", keywords: ["cab", "taxi", "auto", "uber", "ola", "scooter", "bike", "rental", "transport", "bus", "metro"] },
  { name: "Fuel", emoji: "⛽", color: "#8A6A2F", keywords: ["petrol", "fuel", "diesel", "cng", "gas"] },
  { name: "Flights", emoji: "✈️", color: "#4B6A86", keywords: ["flight", "airfare", "airline", "plane", "airport"] },
  { name: "Train", emoji: "🚆", color: "#7A3B52", keywords: ["train", "railway", "ticket train"] },
  { name: "Shopping", emoji: "🛍️", color: "#9A5B78", keywords: ["shopping", "clothes", "souvenir", "gift", "market", "mall"] },
  { name: "Tickets", emoji: "🎟️", color: "#B08A3E", keywords: ["ticket", "entry", "pass", "show"] },
  { name: "Entertainment", emoji: "🎮", color: "#3F6B57", keywords: ["movie", "game", "water sports", "sports", "club", "concert", "activity", "activities", "adventure"] },
  { name: "Cafe", emoji: "☕", color: "#6B4E3D", keywords: ["coffee", "cafe", "tea", "bakery", "breakfast"] },
  { name: "Medical", emoji: "🏥", color: "#C6523C", keywords: ["medicine", "medical", "doctor", "hospital", "pharmacy", "first aid"] },
  { name: "Groceries", emoji: "🛒", color: "#5B6B3A", keywords: ["groceries", "grocery", "supermarket", "vegetables", "milk", "water bottle"] },
  { name: "Parking", emoji: "🅿️", color: "#4B5A6B", keywords: ["parking"] },
  { name: "Toll", emoji: "🛣️", color: "#3F6B57", keywords: ["toll", "fastag"] },
  { name: "Miscellaneous", emoji: "📦", color: "#6E7268", keywords: [] },
];

export const TRIP_TYPES = ["Vacation", "Road Trip", "College Trip", "Party", "Dinner", "Flatmates", "Event", "Other"] as const;

export const MEMBER_COLORS = [
  "#164B36", "#A4552F", "#2A6478", "#B08A3E", "#7A3B52", "#3F6B57", "#4B5A6B", "#6B4E3D", "#5B6B3A", "#8A5A2B",
];

export const AVATAR_EMOJIS = ["😎", "🚀", "🌴", "🦁", "🐸", "🦊", "🐼", "🐯", "🦄", "🐙", "🍕", "🎧", "🏄", "🧑‍🚀", "👻", "🤙"];

export const FUN_NICKNAMES = [
  "Budget Nawab", "Chai Boss", "Map Master", "Selfie King", "Snack Destroyer", "Late Latif", "Group Photographer",
  "Window-Seat Warrior", "Itinerary Machine", "DJ of the Trip", "Hisaab Guru", "Packing Pro", "Sunset Chaser", "The Planner",
];

export const EXPENSE_REACTIONS = ["😂", "😭", "💀", "❤️", "👍", "🤝", "🔥", "👀"];

export const COVER_OPTIONS: { id: string; label: string; emoji: string; gradient: string }[] = [
  { id: "beach", label: "Beach", emoji: "🌴", gradient: "linear-gradient(150deg,#0F4C4A 0%,#2A817A 58%,#C9D99B 100%)" },
  { id: "mountains", label: "Mountains", emoji: "🏔️", gradient: "linear-gradient(150deg,#173A2E 0%,#3F6B57 58%,#B8C7BA 100%)" },
  { id: "city", label: "City", emoji: "🌃", gradient: "linear-gradient(150deg,#1C1C1A 0%,#4A4136 58%,#B48A5A 100%)" },
  { id: "party", label: "Party", emoji: "🎉", gradient: "linear-gradient(150deg,#5B1F1A 0%,#B4552F 58%,#E7C188 100%)" },
  { id: "road", label: "Road Trip", emoji: "🛣️", gradient: "linear-gradient(150deg,#3A2A17 0%,#9A6A2F 58%,#D9C9A3 100%)" },
  { id: "camping", label: "Camping", emoji: "🏕️", gradient: "linear-gradient(150deg,#10291D 0%,#2E5A3A 58%,#A7BD7F 100%)" },
  { id: "food", label: "Food Run", emoji: "🍕", gradient: "linear-gradient(150deg,#4A1D1D 0%,#A04A33 58%,#E0B06A 100%)" },
  { id: "dinner", label: "Dinner", emoji: "🍽️", gradient: "linear-gradient(150deg,#1B2A33 0%,#3E5D6C 58%,#C7B299 100%)" },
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
