import "server-only";
import type { User } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "./admin";
import { emptyDb } from "@/lib/store";
import { splitEqual } from "@/lib/calculations/split-engine";
import { ACHIEVEMENTS } from "@/lib/achievements";
import { DEFAULT_SETTINGS, levelForXp } from "@/lib/constants/categories";
import type {
  ActivityRecord,
  DbShape,
  ExpenseItemInput,
  ExpenseRecord,
  GameResultRecord,
  NotificationRecord,
  ReminderRecord,
  SettlementRecord,
  TripMemberRecord,
  TripRecord,
  UnlockedAchievement,
  UserRecord,
  XpEventRecord,
} from "@/types";

function sanitizeUsername(raw: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "");
  const base = cleaned.length >= 3 ? cleaned.slice(0, 15) : `user_${cleaned || "contri"}`;
  return base;
}

export function profileRowToUserRecord(
  row: Record<string, unknown>,
  email: string,
  isDemo = false,
  upiId: string | null = null,
): UserRecord {
  return {
    id: String(row.id),
    email: email.toLowerCase(),
    passwordHash: null,
    fullName: String(row.full_name || "Traveler"),
    username: String(row.username || "traveler"),
    avatarColor: String(row.avatar_color || "#8B5CF6"),
    favoriteEmoji: String(row.favorite_emoji || "🌴"),
    defaultCurrency: String(row.default_currency || "INR"),
    bio: String(row.bio || ""),
    theme: row.theme === "light" ? "light" : "dark",
    upiId,
    xp: Number(row.xp ?? 0),
    isDemo,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

export async function ensureSupabaseProfile(
  authUser: User,
  overrides?: { fullName?: string; username?: string; favoriteEmoji?: string; isDemo?: boolean },
): Promise<UserRecord> {
  const admin = createSupabaseAdminClient();
  const [{ data: existing, error: fetchErr }, { data: payPref }] = await Promise.all([
    admin.from("profiles").select("*").eq("id", authUser.id).maybeSingle(),
    admin.from("payment_preferences").select("upi_id").eq("user_id", authUser.id).maybeSingle(),
  ]);

  if (fetchErr) {
    throw new Error(`Failed to fetch profile: ${fetchErr.message}`);
  }

  const isDemo = overrides?.isDemo ?? Boolean(authUser.user_metadata?.is_demo);
  const email = (authUser.email ?? `${authUser.id}@contri.local`).toLowerCase();

  if (existing) {
    return profileRowToUserRecord(
      existing as Record<string, unknown>,
      email,
      isDemo,
      payPref?.upi_id ? String(payPref.upi_id) : null,
    );
  }

  const metaName =
    overrides?.fullName ??
    (typeof authUser.user_metadata?.full_name === "string" ? authUser.user_metadata.full_name : undefined) ??
    email.split("@")[0] ??
    "Traveler";

  const baseUsername = sanitizeUsername(
    overrides?.username ??
      (typeof authUser.user_metadata?.username === "string" ? authUser.user_metadata.username : undefined) ??
      email.split("@")[0] ??
      "traveler",
  );

  // Ensure unique username if collision occurs.
  let username = baseUsername;
  const { data: taken } = await admin.from("profiles").select("id").eq("username", username).maybeSingle();
  if (taken) {
    username = `${baseUsername.slice(0, 14)}_${authUser.id.slice(0, 5)}`.toLowerCase();
  }

  const colors = ["#164B36", "#A4552F", "#2A6478", "#B08A3E", "#7A3B52", "#3F6B57"];
  const colorIdx = authUser.id.charCodeAt(0) % colors.length;

  const insertPayload = {
    id: authUser.id,
    full_name: metaName.trim() || "Traveler",
    username,
    avatar_color: colors[colorIdx],
    favorite_emoji: overrides?.favoriteEmoji ?? (isDemo ? "😎" : "🌴"),
    default_currency: "INR",
    bio: "",
    theme: "dark",
    xp: 0,
    level: 1,
  };

  const { data: created, error: insertErr } = await admin
    .from("profiles")
    .insert(insertPayload)
    .select("*")
    .single();

  if (insertErr) {
    throw new Error(`Failed to create profile: ${insertErr.message}`);
  }

  return profileRowToUserRecord(created as Record<string, unknown>, email, isDemo);
}

export async function loadSupabaseDb(userId: string): Promise<DbShape> {
  const admin = createSupabaseAdminClient();
  const db = emptyDb();

  // 1. Load user's profile, payment prefs, memberships, owned trips, and user-level data in parallel
  const [
    { data: profileRow },
    { data: payPrefRow },
    { data: myMemberships },
    { data: ownedTrips },
    { data: notifRows },
    { data: xpRows },
    { data: achRows },
  ] = await Promise.all([
    admin.from("profiles").select("*").eq("id", userId).maybeSingle(),
    admin.from("payment_preferences").select("upi_id").eq("user_id", userId).maybeSingle(),
    admin.from("trip_members").select("trip_id").eq("user_id", userId),
    admin.from("trips").select("id").eq("owner_id", userId),
    admin.from("notifications").select("*").eq("recipient_user_id", userId).order("created_at", { ascending: false }),
    admin.from("xp_transactions").select("*").eq("user_id", userId),
    admin.from("user_achievements").select("*, achievements(achievement_code)").eq("user_id", userId),
  ]);

  if (profileRow) {
    const uname = String((profileRow as Record<string, unknown>).username ?? "");
    db.users.push(
      profileRowToUserRecord(
        profileRow as Record<string, unknown>,
        "",
        uname.startsWith("aryan_"),
        payPrefRow?.upi_id ? String(payPrefRow.upi_id) : null,
      ),
    );
  }

  const tripIds = [...new Set((myMemberships ?? []).map((m) => String(m.trip_id)))];
  for (const t of ownedTrips ?? []) {
    if (!tripIds.includes(String(t.id))) tripIds.push(String(t.id));
  }

  db.notifications = (notifRows ?? []).map((n): NotificationRecord => {
    const meta = (n.metadata as Record<string, unknown> | null) ?? {};
    return {
      id: String(n.id),
      userId: String(n.recipient_user_id),
      tripId: n.trip_id ? String(n.trip_id) : null,
      title: String(n.title),
      message: String(n.message),
      emoji: String(meta.emoji ?? "🔔"),
      isRead: Boolean(n.is_read),
      createdAt: String(n.created_at),
    };
  });

  db.xpEvents = (xpRows ?? []).map((x): XpEventRecord => ({
    id: String(x.id),
    userId: String(x.user_id),
    key: String(x.unique_event_key),
    amount: Number(x.xp_amount),
    createdAt: String(x.created_at),
  }));

  db.achievements = (achRows ?? []).map((a): UnlockedAchievement => {
    const ach = (a.achievements as { achievement_code?: string } | null) ?? {};
    return {
      userId: String(a.user_id),
      code: String(ach.achievement_code ?? ""),
      tripId: a.trip_id ? String(a.trip_id) : null,
      unlockedAt: String(a.unlocked_at),
    };
  }).filter((a) => a.code);

  if (tripIds.length === 0) return db;

  // 2. Load trip data in parallel
  const [
    { data: tripRows },
    { data: memberRows },
    { data: expenseRows },
    { data: settlementRows },
    { data: activityRows },
    { data: gameRows },
    { data: reminderRows },
  ] = await Promise.all([
    admin.from("trips").select("*").in("id", tripIds),
    admin.from("trip_members").select("*").in("trip_id", tripIds),
    admin.from("expenses").select("*, expense_payers(*), expense_splits(*), expense_items(*, expense_item_assignments(*))").in("trip_id", tripIds),
    admin.from("settlements").select("*").in("trip_id", tripIds),
    admin.from("activities").select("*").in("trip_id", tripIds).order("created_at", { ascending: false }).limit(200),
    admin.from("game_sessions").select("*").in("trip_id", tripIds),
    admin.from("reminders").select("*").in("trip_id", tripIds),
  ]);

  // Also load profiles & UPI preferences of other members in these trips
  const memberUserIds = [...new Set((memberRows ?? []).map((m) => m.user_id).filter(Boolean).map(String))].filter(
    (id) => id !== userId,
  );
  if (memberUserIds.length > 0) {
    const [{ data: coProfiles }, { data: coPayPrefs }] = await Promise.all([
      admin.from("profiles").select("*").in("id", memberUserIds),
      admin.from("payment_preferences").select("user_id, upi_id").in("user_id", memberUserIds),
    ]);
    const upiMap = new Map((coPayPrefs ?? []).map((p) => [String(p.user_id), p.upi_id ? String(p.upi_id) : null]));
    for (const p of coProfiles ?? []) {
      const pid = String((p as Record<string, unknown>).id);
      db.users.push(profileRowToUserRecord(p as Record<string, unknown>, "", false, upiMap.get(pid) ?? null));
    }
  }

  db.trips = (tripRows ?? []).map((t): TripRecord => {
    const rawSettings = (t.settings as Record<string, unknown> | null) ?? {};
    const plannedBudgetMinor =
      typeof rawSettings.plannedBudgetMinor === "number"
        ? rawSettings.plannedBudgetMinor
        : Number(t.total_budget_minor ?? 0);
    return {
      id: String(t.id),
      ownerId: String(t.owner_id),
      name: String(t.name),
      description: String(t.description ?? ""),
      destination: String(t.destination ?? ""),
      tripType: String(t.trip_type ?? "Vacation"),
      emoji: String(t.trip_emoji ?? "🌴"),
      cover: String(t.cover_image_url ?? "beach"),
      baseCurrency: String(t.base_currency ?? "INR"),
      startDate: t.start_date ? String(t.start_date) : null,
      endDate: t.end_date ? String(t.end_date) : null,
      budgetMinor: Number(t.total_budget_minor ?? 0),
      plannedBudgetMinor,
      status: (t.status as TripRecord["status"]) ?? "upcoming",
      isArchived: Boolean(t.is_archived),
      isPinned: Boolean(t.is_pinned),
      settings: { ...DEFAULT_SETTINGS, ...(rawSettings as Partial<TripRecord["settings"]>) },
      createdAt: String(t.created_at),
      updatedAt: String(t.updated_at),
    };
  });

  db.members = (memberRows ?? []).map((m): TripMemberRecord => ({
    id: String(m.id),
    tripId: String(m.trip_id),
    userId: m.user_id ? String(m.user_id) : null,
    displayName: String(m.display_name),
    avatarColor: String(m.avatar_color ?? "#8B5CF6"),
    emoji: String(m.emoji ?? "😎"),
    role: (m.role as TripMemberRecord["role"]) ?? "member",
    status: (m.membership_status as TripMemberRecord["status"]) ?? "active",
    isGuest: Boolean(m.guest_status),
    nickname: m.nickname ? String(m.nickname) : undefined,
    joinedAt: String(m.joined_at),
  }));

  const hiddenExpenseIds = new Set<string>();
  for (const t of tripRows ?? []) {
    const rawSettings = (t.settings as Record<string, unknown> | null) ?? {};
    if (Array.isArray(rawSettings.hiddenExpenseIds)) {
      for (const id of rawSettings.hiddenExpenseIds) hiddenExpenseIds.add(String(id));
    }
  }

  db.expenses = (expenseRows ?? []).map((e): ExpenseRecord => {
    const eid = String(e.id);
    const payers = ((e.expense_payers as Record<string, unknown>[] | null) ?? [])
      .map((p) => ({ memberId: String(p.trip_member_id), amountMinor: Number(p.amount_paid_minor) }));
    const splits = ((e.expense_splits as Record<string, unknown>[] | null) ?? [])
      .map((s) => ({ memberId: String(s.trip_member_id), amountMinor: Number(s.amount_owed_minor) }));
    const eItems = (e.expense_items as Record<string, unknown>[] | null) ?? [];
    const items: ExpenseItemInput[] | undefined =
      eItems.length > 0
        ? eItems.map((i) => ({
            name: String(i.item_name),
            amountMinor: Number(i.total_price_minor),
            memberIds: ((i.expense_item_assignments as Record<string, unknown>[] | null) ?? [])
              .map((a) => String(a.trip_member_id)),
          }))
        : undefined;
    const isPrivate = e.visibility === "private";
    return {
      id: eid,
      tripId: String(e.trip_id),
      title: String(e.title),
      amountMinor: Number(e.amount_minor),
      currency: String(e.currency ?? "INR"),
      categoryName: String(e.category_name ?? "Miscellaneous"),
      categoryEmoji: String(e.category_emoji ?? "📦"),
      splitMethod: e.split_method as ExpenseRecord["splitMethod"],
      payers,
      splits,
      items,
      notes: String(e.description ?? ""),
      date: String(e.expense_date),
      createdByMemberId: String(e.created_by_member_id),
      isPrivate,
      isHidden: hiddenExpenseIds.has(eid),
      personalMemberId: isPrivate ? String(e.created_by_member_id) : null,
      receiptName: e.receipt_name ? String(e.receipt_name) : null,
      version: Number(e.version ?? 1),
      createdAt: String(e.created_at),
      updatedAt: String(e.updated_at),
      deletedAt: e.deleted_at ? String(e.deleted_at) : null,
      idempotencyKey: e.idempotency_key ? String(e.idempotency_key) : undefined,
    };
  });

  db.settlements = (settlementRows ?? []).map((s): SettlementRecord => ({
    id: String(s.id),
    tripId: String(s.trip_id),
    fromMemberId: String(s.sender_member_id),
    toMemberId: String(s.receiver_member_id),
    amountMinor: Number(s.amount_minor),
    currency: String(s.currency ?? "INR"),
    method: s.payment_method as SettlementRecord["method"],
    reference: String(s.payment_reference ?? ""),
    status: s.status as SettlementRecord["status"],
    recordedByMemberId: String(s.recorded_by),
    confirmedAt: s.confirmed_at ? String(s.confirmed_at) : null,
    rejectedAt: s.rejected_at ? String(s.rejected_at) : null,
    createdAt: String(s.created_at),
    idempotencyKey: s.idempotency_key ? String(s.idempotency_key) : undefined,
  }));

  db.activities = (activityRows ?? []).map((a): ActivityRecord => {
    const meta = (a.metadata as Record<string, unknown> | null) ?? {};
    return {
      id: String(a.id),
      tripId: String(a.trip_id),
      type: String(a.activity_type),
      actorMemberId: a.actor_id ? String(a.actor_id) : null,
      text: String(meta.text ?? ""),
      emoji: String(meta.emoji ?? "📝"),
      createdAt: String(a.created_at),
    };
  });

  db.games = (gameRows ?? []).map((g): GameResultRecord => {
    const state = (g.public_game_state as Record<string, unknown> | null) ?? {};
    return {
      id: String(g.id),
      tripId: String(g.trip_id),
      gameType: String(g.game_type),
      title: String(state.title ?? g.game_type),
      winnerMemberId: String(state.winnerMemberId ?? g.host_member_id),
      detail: String(state.detail ?? ""),
      createdAt: String(g.created_at),
    };
  });

  db.reminders = (reminderRows ?? []).map((r): ReminderRecord => ({
    id: String(r.id),
    tripId: String(r.trip_id),
    senderMemberId: String(r.sender_member_id),
    receiverMemberId: String(r.receiver_member_id),
    amountMinor: 0,
    personality: String(r.reminder_type ?? "friendly"),
    message: String(r.message),
    createdAt: String(r.created_at),
  }));

  return db;
}

function changedItems<T extends { id: string }>(before: T[], after: T[]): T[] {
  const beforeMap = new Map(before.map((item) => [item.id, JSON.stringify(item)]));
  return after.filter((item) => beforeMap.get(item.id) !== JSON.stringify(item));
}

export async function persistSupabaseDiff(before: DbShape, after: DbShape): Promise<void> {
  const admin = createSupabaseAdminClient();

  // 1. Deleted trips (e.g. demo reset or trip deletion)
  const afterTripIds = new Set(after.trips.map((t) => t.id));
  const deletedTripIds = before.trips.filter((t) => !afterTripIds.has(t.id)).map((t) => t.id);
  if (deletedTripIds.length > 0) {
    const { error } = await admin.from("trips").delete().in("id", deletedTripIds);
    if (error) throw new Error(`Failed to delete trips: ${error.message}`);
  }

  // 2. Updated profiles & payment preferences
  for (const u of changedItems(before.users, after.users)) {
    const { error } = await admin
      .from("profiles")
      .update({
        full_name: u.fullName,
        username: u.username,
        avatar_color: u.avatarColor,
        favorite_emoji: u.favoriteEmoji,
        default_currency: u.defaultCurrency,
        bio: u.bio,
        theme: u.theme,
        xp: u.xp,
        level: Math.min(10, Math.max(1, levelForXp(u.xp).level)),
        updated_at: new Date().toISOString(),
      })
      .eq("id", u.id);
    if (error) throw new Error(`Failed to update profile: ${error.message}`);

    const beforeUser = before.users.find((x) => x.id === u.id);
    if (beforeUser?.upiId !== u.upiId) {
      const { error: payErr } = await admin.from("payment_preferences").upsert(
        {
          user_id: u.id,
          upi_id: u.upiId || null,
          recipient_display_name: u.fullName,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );
      if (payErr) throw new Error(`Failed to update payment preferences: ${payErr.message}`);
    }
  }

  // 3. Upsert trips (including hiddenExpenseIds in settings)
  const upsertedTrips = changedItems(before.trips, after.trips);
  if (upsertedTrips.length > 0) {
    const { error } = await admin.from("trips").upsert(
      upsertedTrips.map((t) => ({
        id: t.id,
        name: t.name,
        description: t.description,
        destination: t.destination,
        trip_type: t.tripType,
        trip_emoji: t.emoji,
        cover_image_url: t.cover,
        owner_id: t.ownerId,
        base_currency: t.baseCurrency,
        start_date: t.startDate,
        end_date: t.endDate,
        total_budget_minor: t.budgetMinor,
        status: t.status,
        settings: {
          ...t.settings,
          plannedBudgetMinor: t.plannedBudgetMinor,
          hiddenExpenseIds: after.expenses
            .filter((e) => e.tripId === t.id && !e.deletedAt && e.isHidden)
            .map((e) => e.id),
        },
        is_archived: t.isArchived,
        is_pinned: t.isPinned,
        created_at: t.createdAt,
        updated_at: t.updatedAt,
      })),
    );
    if (error) throw new Error(`Failed to save trips: ${error.message}`);
  }

  // 4. Upsert members
  const upsertedMembers = changedItems(before.members, after.members);
  if (upsertedMembers.length > 0) {
    const { error } = await admin.from("trip_members").upsert(
      upsertedMembers.map((m) => ({
        id: m.id,
        trip_id: m.tripId,
        user_id: m.userId,
        display_name: m.displayName,
        avatar_color: m.avatarColor,
        emoji: m.emoji,
        nickname: m.nickname ?? null,
        role: m.role,
        membership_status: m.status,
        guest_status: m.isGuest,
        joined_at: m.joinedAt,
      })),
    );
    if (error) throw new Error(`Failed to save members: ${error.message}`);
  }

  // 5. Upsert expenses & their payers/splits/items
  const upsertedExpenses = changedItems(before.expenses, after.expenses);
  if (upsertedExpenses.length > 0) {
    const memberUserMap = new Map(after.members.map((m) => [m.id, m.userId]));
    const { error: expErr } = await admin.from("expenses").upsert(
      upsertedExpenses.map((e) => ({
        id: e.id,
        trip_id: e.tripId,
        created_by: memberUserMap.get(e.createdByMemberId) ?? null,
        created_by_member_id: e.createdByMemberId,
        title: e.title,
        description: e.notes,
        category_name: e.categoryName,
        category_emoji: e.categoryEmoji,
        amount_minor: e.amountMinor,
        currency: e.currency,
        split_method: e.splitMethod,
        expense_date: e.date,
        visibility: e.isPrivate ? "private" : "trip",
        status: e.deletedAt ? "deleted" : "active",
        version: e.version,
        idempotency_key: e.idempotencyKey ?? null,
        receipt_name: e.receiptName ?? null,
        created_at: e.createdAt,
        updated_at: e.updatedAt,
        deleted_at: e.deletedAt,
      })),
    );
    if (expErr) throw new Error(`Failed to save expenses: ${expErr.message}`);

    for (const e of upsertedExpenses) {
      await admin.from("expense_payers").delete().eq("expense_id", e.id);
      if (e.payers.length > 0) {
        const { error } = await admin.from("expense_payers").insert(
          e.payers.map((p) => ({
            expense_id: e.id,
            trip_member_id: p.memberId,
            amount_paid_minor: p.amountMinor,
          })),
        );
        if (error) throw new Error(`Failed to save expense payers: ${error.message}`);
      }

      await admin.from("expense_splits").delete().eq("expense_id", e.id);
      if (e.splits.length > 0) {
        const { error } = await admin.from("expense_splits").insert(
          e.splits.map((s) => ({
            expense_id: e.id,
            trip_member_id: s.memberId,
            amount_owed_minor: s.amountMinor,
          })),
        );
        if (error) throw new Error(`Failed to save expense splits: ${error.message}`);
      }

      await admin.from("expense_items").delete().eq("expense_id", e.id);
      if (e.items && e.items.length > 0) {
        for (const item of e.items) {
          const { data: insertedItem, error: itemErr } = await admin
            .from("expense_items")
            .insert({
              expense_id: e.id,
              item_name: item.name,
              quantity: 1,
              unit_price_minor: item.amountMinor,
              total_price_minor: item.amountMinor,
            })
            .select("id")
            .single();
          if (itemErr) throw new Error(`Failed to save expense item: ${itemErr.message}`);
          if (insertedItem && item.memberIds.length > 0) {
            // Reuse the split engine so the remainder is shared and the sum matches the item amount.
            const allocations = splitEqual(item.amountMinor, [...new Set(item.memberIds)]);
            const { error: assignErr } = await admin.from("expense_item_assignments").insert(
              allocations.map((a) => ({
                expense_item_id: insertedItem.id,
                trip_member_id: a.memberId,
                allocated_amount_minor: a.amountMinor,
              })),
            );
            if (assignErr) throw new Error(`Failed to save item assignments: ${assignErr.message}`);
          }
        }
      }
    }
  }

  // 6. Upsert settlements
  const upsertedSettlements = changedItems(before.settlements, after.settlements);
  if (upsertedSettlements.length > 0) {
    const { error } = await admin.from("settlements").upsert(
      upsertedSettlements.map((s) => ({
        id: s.id,
        trip_id: s.tripId,
        sender_member_id: s.fromMemberId,
        receiver_member_id: s.toMemberId,
        amount_minor: s.amountMinor,
        currency: s.currency,
        payment_method: s.method,
        payment_reference: s.reference,
        status: s.status,
        recorded_by: s.recordedByMemberId,
        confirmed_at: s.confirmedAt,
        rejected_at: s.rejectedAt,
        idempotency_key: s.idempotencyKey ?? null,
        created_at: s.createdAt,
      })),
    );
    if (error) throw new Error(`Failed to save settlements: ${error.message}`);
  }

  // 7. Insert new activities
  const beforeActIds = new Set(before.activities.map((a) => a.id));
  const newActivities = after.activities.filter((a) => !beforeActIds.has(a.id));
  if (newActivities.length > 0) {
    const { error } = await admin.from("activities").insert(
      newActivities.map((a) => ({
        id: a.id,
        trip_id: a.tripId,
        actor_id: a.actorMemberId,
        activity_type: a.type,
        metadata: { text: a.text, emoji: a.emoji },
        created_at: a.createdAt,
      })),
    );
    if (error) throw new Error(`Failed to save activities: ${error.message}`);
  }

  // 8. Upsert notifications
  const upsertedNotifs = changedItems(before.notifications, after.notifications);
  if (upsertedNotifs.length > 0) {
    const { error } = await admin.from("notifications").upsert(
      upsertedNotifs.map((n) => ({
        id: n.id,
        recipient_user_id: n.userId,
        trip_id: n.tripId,
        notification_type: "general",
        title: n.title,
        message: n.message,
        metadata: { emoji: n.emoji },
        is_read: n.isRead,
        read_at: n.isRead ? new Date().toISOString() : null,
        created_at: n.createdAt,
      })),
    );
    if (error) throw new Error(`Failed to save notifications: ${error.message}`);
  }

  // 9. Insert new XP events
  const beforeXpIds = new Set(before.xpEvents.map((x) => x.id));
  const newXp = after.xpEvents.filter((x) => !beforeXpIds.has(x.id));
  if (newXp.length > 0) {
    const { error } = await admin.from("xp_transactions").upsert(
      newXp.map((x) => ({
        id: x.id,
        user_id: x.userId,
        action_type: x.key.split(":")[0] || "activity",
        xp_amount: x.amount,
        unique_event_key: x.key,
        created_at: x.createdAt,
      })),
      { onConflict: "user_id,unique_event_key", ignoreDuplicates: true },
    );
    if (error) throw new Error(`Failed to save XP events: ${error.message}`);
  }

  // 10. Insert newly unlocked achievements
  const beforeAchKeys = new Set(before.achievements.map((a) => `${a.userId}:${a.code}`));
  const newAchs = after.achievements.filter((a) => !beforeAchKeys.has(`${a.userId}:${a.code}`));
  if (newAchs.length > 0) {
    const codes = [...new Set(newAchs.map((a) => a.code))];
    for (const code of codes) {
      const def = ACHIEVEMENTS.find((d) => d.code === code);
      if (def) {
        await admin.from("achievements").upsert(
          {
            achievement_code: def.code,
            name: def.name,
            description: def.description,
            icon: def.icon,
            rarity: def.rarity,
            xp_reward: def.xp,
          },
          { onConflict: "achievement_code", ignoreDuplicates: true },
        );
      }
    }
    const { data: achDefs } = await admin
      .from("achievements")
      .select("id, achievement_code")
      .in("achievement_code", codes);
    const codeToId = new Map((achDefs ?? []).map((d) => [String(d.achievement_code), String(d.id)]));

    const rows = newAchs
      .map((a) => {
        const achId = codeToId.get(a.code);
        if (!achId) return null;
        return {
          user_id: a.userId,
          achievement_id: achId,
          trip_id: a.tripId,
          unlocked_at: a.unlockedAt,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    if (rows.length > 0) {
      const { error } = await admin
        .from("user_achievements")
        .upsert(rows, { onConflict: "user_id,achievement_id", ignoreDuplicates: true });
      if (error) throw new Error(`Failed to save achievements: ${error.message}`);
    }
  }

  // 11. Insert new games
  const beforeGameIds = new Set(before.games.map((g) => g.id));
  const newGames = after.games.filter((g) => !beforeGameIds.has(g.id));
  if (newGames.length > 0) {
    const { error } = await admin.from("game_sessions").insert(
      newGames.map((g) => ({
        id: g.id,
        trip_id: g.tripId,
        host_member_id: g.winnerMemberId,
        game_type: g.gameType,
        room_code: g.id.slice(0, 8).toUpperCase(),
        game_status: "completed",
        public_game_state: { title: g.title, winnerMemberId: g.winnerMemberId, detail: g.detail },
        created_at: g.createdAt,
      })),
    );
    if (error) throw new Error(`Failed to save games: ${error.message}`);
  }

  // 12. Insert new reminders
  const beforeRemIds = new Set(before.reminders.map((r) => r.id));
  const newReminders = after.reminders.filter((r) => !beforeRemIds.has(r.id));
  if (newReminders.length > 0) {
    const { error } = await admin.from("reminders").insert(
      newReminders.map((r) => ({
        id: r.id,
        trip_id: r.tripId,
        sender_member_id: r.senderMemberId,
        receiver_member_id: r.receiverMemberId,
        reminder_type: r.personality,
        message: r.message,
        created_at: r.createdAt,
      })),
    );
    if (error) throw new Error(`Failed to save reminders: ${error.message}`);
  }
}
