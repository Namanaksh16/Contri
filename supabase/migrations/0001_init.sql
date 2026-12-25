-- Contri — PostgreSQL schema for Supabase (production target).
-- The bundled app runs in local mode (data/db.json) with the same logic.
-- Apply this migration with `supabase db push` after linking a Supabase project.
-- All money is stored as integer minor units (paise for INR). Never floats.

create extension if not exists "pgcrypto";

-- ============================================================
-- 1. Profiles & preferences
-- ============================================================
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  username text unique not null check (username ~ '^[a-z0-9_]{3,20}$'),
  avatar_url text,
  avatar_color text not null default '#8B5CF6',
  bio text not null default '',
  favorite_emoji text not null default '🌴',
  default_currency text not null default 'INR',
  preferred_language text not null default 'en',
  theme text not null default 'dark' check (theme in ('dark','light')),
  accent_color text not null default '#C6FF3D',
  xp integer not null default 0 check (xp >= 0),
  level integer not null default 1 check (level between 1 and 10),
  profile_visibility text not null default 'private',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists user_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references profiles(id) on delete cascade,
  notification_preferences jsonb not null default '{}',
  privacy_preferences jsonb not null default '{}',
  appearance_preferences jsonb not null default '{}',
  financial_preferences jsonb not null default '{}',
  accessibility_preferences jsonb not null default '{}',
  language text not null default 'en',
  timezone text not null default 'Asia/Kolkata',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists payment_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references profiles(id) on delete cascade,
  upi_id text,
  preferred_payment_method text not null default 'upi',
  recipient_display_name text,
  payment_visibility text not null default 'settlement_only',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================
-- 2. Trips & members
-- ============================================================
create table if not exists trips (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  destination text not null default '',
  trip_type text not null default 'Vacation',
  trip_emoji text not null default '🌴',
  cover_image_url text,
  owner_id uuid not null references profiles(id),
  base_currency text not null default 'INR',
  start_date date,
  end_date date,
  total_budget_minor bigint not null default 0 check (total_budget_minor >= 0),
  status text not null default 'upcoming' check (status in ('upcoming','active','completed','settled')),
  settings jsonb not null default '{}',
  is_archived boolean not null default false,
  is_pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists trips_owner_idx on trips(owner_id);
create index if not exists trips_status_idx on trips(status) where not is_archived;

create table if not exists trip_members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  user_id uuid references profiles(id) on delete set null,
  display_name text not null,
  avatar_url text,
  avatar_color text not null default '#8B5CF6',
  emoji text not null default '😎',
  nickname text,
  role text not null default 'member' check (role in ('owner','admin','member','viewer')),
  membership_status text not null default 'active' check (membership_status in ('active','inactive')),
  guest_status boolean not null default true,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists trip_members_trip_idx on trip_members(trip_id);
create index if not exists trip_members_user_idx on trip_members(user_id);
create unique index if not exists one_user_membership_per_trip on trip_members(trip_id, user_id) where user_id is not null;

-- ============================================================
-- 3. Invitations
-- ============================================================
create table if not exists invitations (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  created_by uuid not null references profiles(id),
  token_hash text not null unique,
  invitation_type text not null default 'link' check (invitation_type in ('link','email','username','qr','claim')),
  assigned_role text not null default 'member' check (assigned_role in ('admin','member','viewer')),
  guest_member_id uuid references trip_members(id) on delete set null,
  maximum_uses integer not null default 1 check (maximum_uses >= 0),
  current_uses integer not null default 0 check (current_uses >= 0),
  requires_approval boolean not null default false,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists invitations_trip_idx on invitations(trip_id);

-- ============================================================
-- 4. Expenses
-- ============================================================
create table if not exists expense_categories (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid references trips(id) on delete cascade,
  created_by uuid references profiles(id),
  name text not null,
  emoji text not null default '📦',
  color text not null default '#94A3B8',
  icon text,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  created_by uuid references profiles(id) on delete set null,
  created_by_member_id uuid not null references trip_members(id),
  title text not null,
  description text not null default '',
  category_id uuid references expense_categories(id),
  category_name text not null default 'Miscellaneous',
  category_emoji text not null default '📦',
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null default 'INR',
  original_amount_minor bigint,
  original_currency text,
  exchange_rate numeric(18,8),
  exchange_rate_timestamp timestamptz,
  split_method text not null check (split_method in ('equal','exact','percentage','shares','itemwise','personal')),
  expense_date timestamptz not null default now(),
  visibility text not null default 'trip' check (visibility in ('trip','private')),
  status text not null default 'active' check (status in ('active','deleted')),
  version integer not null default 1,
  idempotency_key text,
  receipt_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists expenses_trip_idx on expenses(trip_id) where deleted_at is null;
create index if not exists expenses_date_idx on expenses(trip_id, expense_date);
create unique index if not exists one_expense_per_idempotency_key on expenses(trip_id, idempotency_key) where idempotency_key is not null;

create table if not exists expense_payers (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references expenses(id) on delete cascade,
  trip_member_id uuid not null references trip_members(id),
  amount_paid_minor bigint not null check (amount_paid_minor >= 0),
  created_at timestamptz not null default now(),
  unique (expense_id, trip_member_id)
);

create table if not exists expense_splits (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references expenses(id) on delete cascade,
  trip_member_id uuid not null references trip_members(id),
  amount_owed_minor bigint not null check (amount_owed_minor >= 0),
  percentage_basis_points integer check (percentage_basis_points between 0 and 10000),
  share_units integer,
  created_at timestamptz not null default now(),
  unique (expense_id, trip_member_id)
);

create table if not exists expense_items (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references expenses(id) on delete cascade,
  item_name text not null,
  quantity integer not null default 1 check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  total_price_minor bigint not null check (total_price_minor >= 0),
  tax_amount_minor bigint not null default 0,
  discount_amount_minor bigint not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists expense_item_assignments (
  id uuid primary key default gen_random_uuid(),
  expense_item_id uuid not null references expense_items(id) on delete cascade,
  trip_member_id uuid not null references trip_members(id),
  allocated_amount_minor bigint not null check (allocated_amount_minor >= 0),
  assigned_quantity integer not null default 1,
  created_at timestamptz not null default now()
);

create table if not exists receipts (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references expenses(id) on delete cascade,
  uploaded_by uuid references profiles(id) on delete set null,
  storage_path text not null,
  file_name text not null,
  file_type text not null,
  file_size integer not null check (file_size > 0),
  ocr_status text not null default 'pending' check (ocr_status in ('pending','processing','done','failed')),
  extracted_data jsonb,
  created_at timestamptz not null default now()
);

-- ============================================================
-- 5. Settlements, budgets, reminders
-- ============================================================
create table if not exists settlements (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  sender_member_id uuid not null references trip_members(id),
  receiver_member_id uuid not null references trip_members(id),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null default 'INR',
  payment_method text not null default 'upi' check (payment_method in ('cash','upi','bank','gpay','phonepe','paytm','other')),
  payment_reference text not null default '',
  status text not null default 'pending' check (status in ('pending','confirmed','rejected','cancelled')),
  recorded_by uuid not null references trip_members(id),
  confirmed_by uuid references trip_members(id),
  confirmed_at timestamptz,
  rejected_at timestamptz,
  rejection_reason text,
  notes text not null default '',
  idempotency_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint no_self_payment check (sender_member_id <> receiver_member_id)
);
create index if not exists settlements_trip_idx on settlements(trip_id);
create index if not exists settlements_status_idx on settlements(trip_id, status);
create unique index if not exists one_settlement_per_idempotency_key on settlements(trip_id, idempotency_key) where idempotency_key is not null;

-- Prevent cross-trip references: a settlement's members must belong to the same trip.
create or replace function enforce_same_trip_settlement() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from trip_members where id = new.sender_member_id and trip_id = new.trip_id)
     or not exists (select 1 from trip_members where id = new.receiver_member_id and trip_id = new.trip_id) then
    raise exception 'Settlement members must belong to the same trip';
  end if;
  return new;
end $$;
drop trigger if exists trg_same_trip_settlement on settlements;
create trigger trg_same_trip_settlement before insert or update on settlements
for each row execute function enforce_same_trip_settlement();

create or replace function enforce_same_trip_expense_rows() returns trigger language plpgsql as $$
declare v_trip uuid;
begin
  select trip_id into v_trip from expenses where id = new.expense_id;
  if not exists (select 1 from trip_members where id = new.trip_member_id and trip_id = v_trip) then
    raise exception 'Expense member must belong to the expense trip';
  end if;
  return new;
end $$;
drop trigger if exists trg_same_trip_payer on expense_payers;
create trigger trg_same_trip_payer before insert or update on expense_payers
for each row execute function enforce_same_trip_expense_rows();
drop trigger if exists trg_same_trip_split on expense_splits;
create trigger trg_same_trip_split before insert or update on expense_splits
for each row execute function enforce_same_trip_expense_rows();

create table if not exists budgets (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  created_by uuid references profiles(id),
  trip_member_id uuid references trip_members(id),
  category_id uuid references expense_categories(id),
  budget_type text not null check (budget_type in ('trip','daily','category','personal','emergency')),
  amount_minor bigint not null check (amount_minor >= 0),
  currency text not null default 'INR',
  alert_thresholds integer[] not null default '{50,75,90,100}',
  is_private boolean not null default false,
  start_date date,
  end_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists reminders (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  sender_member_id uuid not null references trip_members(id),
  receiver_member_id uuid not null references trip_members(id),
  settlement_id uuid references settlements(id) on delete set null,
  reminder_type text not null default 'friendly',
  message text not null,
  delivery_method text not null default 'whatsapp_share',
  scheduled_at timestamptz,
  sent_at timestamptz,
  status text not null default 'draft' check (status in ('draft','shared','sent','cancelled')),
  created_at timestamptz not null default now()
);

-- ============================================================
-- 6. Social features, notifications, audit
-- ============================================================
create table if not exists activities (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  actor_id uuid references trip_members(id) on delete set null,
  activity_type text not null,
  entity_type text,
  entity_id uuid,
  metadata jsonb not null default '{}',
  visibility text not null default 'trip' check (visibility in ('trip','admins','private')),
  created_at timestamptz not null default now()
);
create index if not exists activities_trip_idx on activities(trip_id, created_at desc);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references profiles(id) on delete cascade,
  trip_id uuid references trips(id) on delete cascade,
  notification_type text not null,
  title text not null,
  message text not null,
  action_url text,
  metadata jsonb not null default '{}',
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_recipient_idx on notifications(recipient_user_id, is_read, created_at desc);

create table if not exists comments (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  expense_id uuid references expenses(id) on delete cascade,
  author_member_id uuid not null references trip_members(id),
  parent_comment_id uuid references comments(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 2000),
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists comments_expense_idx on comments(expense_id);

create table if not exists reactions (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  member_id uuid not null references trip_members(id),
  entity_type text not null,
  entity_id uuid not null,
  emoji text not null,
  created_at timestamptz not null default now(),
  unique (member_id, entity_type, entity_id, emoji)
);

create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  actor_user_id uuid references profiles(id) on delete set null,
  action_type text not null,
  entity_type text not null,
  entity_id uuid,
  previous_values jsonb,
  updated_values jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_trip_idx on audit_logs(trip_id, created_at desc);

create table if not exists feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete set null,
  feedback_type text not null default 'general',
  subject text not null,
  message text not null,
  status text not null default 'open' check (status in ('open','reviewing','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  subscription_data jsonb not null,
  device_label text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists sync_operations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  trip_id uuid references trips(id) on delete cascade,
  operation_type text not null,
  entity_type text not null,
  entity_id uuid,
  idempotency_key text not null,
  operation_status text not null default 'pending' check (operation_status in ('pending','processed','conflict','failed')),
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);

-- ============================================================
-- 7. Gamification
-- ============================================================
create table if not exists achievements (
  id uuid primary key default gen_random_uuid(),
  achievement_code text unique not null,
  name text not null,
  description text not null,
  icon text not null,
  badge_image text,
  rarity text not null check (rarity in ('common','rare','epic','legendary','secret')),
  xp_reward integer not null default 25 check (xp_reward >= 0),
  unlock_criteria jsonb not null default '{}',
  is_secret boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists user_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  achievement_id uuid not null references achievements(id) on delete cascade,
  trip_id uuid references trips(id) on delete set null,
  unlocked_at timestamptz not null default now(),
  is_featured boolean not null default false,
  unique (user_id, achievement_id)
);

create table if not exists xp_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  trip_id uuid references trips(id) on delete set null,
  action_type text not null,
  xp_amount integer not null,
  reference_type text,
  reference_id uuid,
  unique_event_key text not null,
  created_at timestamptz not null default now(),
  unique (user_id, unique_event_key)
);

-- ============================================================
-- 8. Games
-- ============================================================
create table if not exists game_sessions (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  host_member_id uuid not null references trip_members(id),
  game_type text not null,
  room_code text unique not null,
  game_status text not null default 'lobby' check (game_status in ('lobby','active','revealed','completed','cancelled')),
  public_game_state jsonb not null default '{}',
  settings jsonb not null default '{}',
  current_round integer not null default 0,
  maximum_rounds integer not null default 1,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists game_sessions_trip_idx on game_sessions(trip_id);

create table if not exists game_participants (
  id uuid primary key default gen_random_uuid(),
  game_session_id uuid not null references game_sessions(id) on delete cascade,
  trip_member_id uuid not null references trip_members(id),
  score integer not null default 0,
  rank integer,
  participant_status text not null default 'joined' check (participant_status in ('joined','left','spectator')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  unique (game_session_id, trip_member_id)
);

create table if not exists game_rounds (
  id uuid primary key default gen_random_uuid(),
  game_session_id uuid not null references game_sessions(id) on delete cascade,
  round_number integer not null,
  question jsonb not null default '{}',
  public_round_state jsonb not null default '{}',
  round_status text not null default 'open' check (round_status in ('open','locked','revealed')),
  started_at timestamptz,
  ended_at timestamptz,
  unique (game_session_id, round_number)
);

-- Secret answers stay in this table; no participant SELECT policy is defined.
create table if not exists game_responses (
  id uuid primary key default gen_random_uuid(),
  game_round_id uuid not null references game_rounds(id) on delete cascade,
  trip_member_id uuid not null references trip_members(id),
  response jsonb not null,
  score_awarded integer not null default 0,
  submitted_at timestamptz not null default now(),
  unique (game_round_id, trip_member_id)
);

create table if not exists game_results (
  id uuid primary key default gen_random_uuid(),
  game_session_id uuid not null references game_sessions(id) on delete cascade,
  trip_member_id uuid not null references trip_members(id),
  final_score integer not null default 0,
  final_rank integer not null default 1,
  is_winner boolean not null default false,
  xp_earned integer not null default 0,
  created_at timestamptz not null default now()
);

-- ============================================================
-- 9. Memories, Wrapped
-- ============================================================
create table if not exists trip_memories (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  uploaded_by uuid references profiles(id) on delete set null,
  storage_path text not null,
  caption text,
  memory_type text not null default 'photo',
  visibility text not null default 'trip' check (visibility in ('trip','private')),
  created_at timestamptz not null default now()
);

create table if not exists trip_wrapped (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  wrapped_type text not null default 'private' check (wrapped_type in ('private','group','social')),
  generated_statistics jsonb not null default '{}',
  story_configuration jsonb not null default '{}',
  visibility text not null default 'private' check (visibility in ('private','trip','public')),
  generated_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (trip_id, user_id, wrapped_type)
);

-- ============================================================
-- 10. Derived views (balances are never stored as editable fields)
-- ============================================================
create or replace view member_balances as
with paid as (
  select ep.trip_member_id, sum(ep.amount_paid_minor) as paid_minor
  from expense_payers ep join expenses e on e.id = ep.expense_id
  where e.deleted_at is null and e.visibility = 'trip'
  group by ep.trip_member_id
),
shares as (
  select es.trip_member_id, sum(es.amount_owed_minor) as share_minor
  from expense_splits es join expenses e on e.id = es.expense_id
  where e.deleted_at is null and e.visibility = 'trip'
  group by es.trip_member_id
),
sent as (
  select sender_member_id as trip_member_id, sum(amount_minor) as sent_minor
  from settlements where status = 'confirmed' group by sender_member_id
),
received as (
  select receiver_member_id as trip_member_id, sum(amount_minor) as received_minor
  from settlements where status = 'confirmed' group by receiver_member_id
)
select m.id as trip_member_id, m.trip_id, m.display_name,
  coalesce(p.paid_minor, 0)::bigint as paid_minor,
  coalesce(s.share_minor, 0)::bigint as share_minor,
  coalesce(st.sent_minor, 0)::bigint as sent_minor,
  coalesce(rc.received_minor, 0)::bigint as received_minor,
  (coalesce(p.paid_minor, 0) - coalesce(s.share_minor, 0) + coalesce(st.sent_minor, 0) - coalesce(rc.received_minor, 0))::bigint as net_minor
from trip_members m
left join paid p on p.trip_member_id = m.id
left join shares s on s.trip_member_id = m.id
left join sent st on st.trip_member_id = m.id
left join received rc on rc.trip_member_id = m.id;

create or replace view trip_expense_totals as
select trip_id, count(*) as expense_count, coalesce(sum(amount_minor), 0)::bigint as total_minor
from expenses where deleted_at is null and visibility = 'trip' group by trip_id;

create or replace view category_spending as
select trip_id, category_name, category_emoji, count(*) as expense_count, coalesce(sum(amount_minor), 0)::bigint as total_minor
from expenses where deleted_at is null and visibility = 'trip' group by trip_id, category_name, category_emoji;

create or replace view daily_spending as
select trip_id, (expense_date at time zone 'UTC')::date as day, count(*) as expense_count, coalesce(sum(amount_minor), 0)::bigint as total_minor
from expenses where deleted_at is null and visibility = 'trip' group by trip_id, day;

create or replace view outstanding_payments as
select trip_id, sum(amount_minor)::bigint as pending_pending_minor
from settlements where status = 'pending' group by trip_id;

create or replace view budget_utilization as
select t.id as trip_id, t.total_budget_minor, coalesce(te.total_minor, 0) as spent_minor,
  case when t.total_budget_minor > 0 then round((coalesce(te.total_minor, 0)::numeric / t.total_budget_minor) * 100, 1) else null end as used_percent
from trips t left join trip_expense_totals te on te.trip_id = t.id;

-- ============================================================
-- 11. Row Level Security
-- ============================================================
create or replace function is_trip_member(p_trip uuid) returns boolean language sql security definer stable as $$
  select exists (
    select 1 from trip_members
    where trip_id = p_trip and user_id = auth.uid() and membership_status = 'active'
  );
$$;

create or replace function trip_role(p_trip uuid) returns text language sql security definer stable as $$
  select role from trip_members
  where trip_id = p_trip and user_id = auth.uid() and membership_status = 'active'
  limit 1;
$$;

alter table profiles enable row level security;
alter table user_preferences enable row level security;
alter table payment_preferences enable row level security;
alter table trips enable row level security;
alter table trip_members enable row level security;
alter table invitations enable row level security;
alter table expense_categories enable row level security;
alter table expenses enable row level security;
alter table expense_payers enable row level security;
alter table expense_splits enable row level security;
alter table expense_items enable row level security;
alter table expense_item_assignments enable row level security;
alter table receipts enable row level security;
alter table settlements enable row level security;
alter table budgets enable row level security;
alter table reminders enable row level security;
alter table activities enable row level security;
alter table notifications enable row level security;
alter table comments enable row level security;
alter table reactions enable row level security;
alter table audit_logs enable row level security;
alter table feedback enable row level security;
alter table push_subscriptions enable row level security;
alter table sync_operations enable row level security;
alter table achievements enable row level security;
alter table user_achievements enable row level security;
alter table xp_transactions enable row level security;
alter table game_sessions enable row level security;
alter table game_participants enable row level security;
alter table game_rounds enable row level security;
alter table game_responses enable row level security;
alter table game_results enable row level security;
alter table trip_memories enable row level security;
alter table trip_wrapped enable row level security;

-- Profiles: own profile only for writes; public fields readable when profile_visibility allows.
create policy profiles_select on profiles for select using (id = auth.uid() or profile_visibility = 'public');
create policy profiles_update on profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_insert on profiles for insert with check (id = auth.uid());

create policy user_prefs_own on user_preferences for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy payment_prefs_own on payment_preferences for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Trips: members read; only owner/admin update; only owner deletes.
create policy trips_select on trips for select using (is_trip_member(id));
create policy trips_insert on trips for insert with check (owner_id = auth.uid());
create policy trips_update on trips for update using (trip_role(id) in ('owner','admin')) with check (trip_role(id) in ('owner','admin'));
create policy trips_delete on trips for delete using (trip_role(id) = 'owner');

-- Trip members: members read; owner/admin manage; user can update self.
create policy trip_members_select on trip_members for select using (is_trip_member(trip_id));
create policy trip_members_insert on trip_members for insert with check (trip_role(trip_id) in ('owner','admin'));
create policy trip_members_update on trip_members for update using (trip_role(trip_id) in ('owner','admin') or user_id = auth.uid()) with check (trip_role(trip_id) in ('owner','admin') or user_id = auth.uid());
create policy trip_members_delete on trip_members for delete using (trip_role(trip_id) = 'owner');

create policy invitations_manage on invitations for all using (trip_role(trip_id) in ('owner','admin')) with check (trip_role(trip_id) in ('owner','admin'));

-- Expenses: private expenses only visible to their owner member; viewers read-only; members add only when allowed.
create policy expenses_select on expenses for select using (
  is_trip_member(trip_id) and (
    visibility = 'trip' or exists (
      select 1 from trip_members tm where tm.id = expenses.created_by_member_id and tm.user_id = auth.uid()
    )
  )
);
create policy expenses_insert on expenses for insert with check (
  is_trip_member(trip_id) and (
    trip_role(trip_id) in ('owner','admin') or
    (trip_role(trip_id) = 'member' and coalesce((select (settings->>'allowMembersAddExpenses')::boolean from trips where id = trip_id), true))
  )
);
create policy expenses_update on expenses for update using (
  trip_role(trip_id) in ('owner','admin') or exists (
    select 1 from trip_members tm where tm.id = expenses.created_by_member_id and tm.user_id = auth.uid()
      and coalesce((select (settings->>'allowMembersEditOwn')::boolean from trips where id = trip_id), true)
  )
) with check (is_trip_member(trip_id));
create policy expenses_delete on expenses for delete using (trip_role(trip_id) in ('owner','admin'));

create policy expense_payers_select on expense_payers for select using (
  exists (select 1 from expenses e where e.id = expense_id and is_trip_member(e.trip_id))
);
create policy expense_payers_write on expense_payers for all using (
  exists (select 1 from expenses e where e.id = expense_id and (trip_role(e.trip_id) in ('owner','admin') or e.visibility = 'trip'))
) with check (
  exists (select 1 from expenses e where e.id = expense_id and (trip_role(e.trip_id) in ('owner','admin') or e.visibility = 'trip'))
);
create policy expense_splits_select on expense_splits for select using (
  exists (select 1 from expenses e where e.id = expense_id and is_trip_member(e.trip_id))
);
create policy expense_splits_write on expense_splits for all using (
  exists (select 1 from expenses e where e.id = expense_id and (trip_role(e.trip_id) in ('owner','admin') or e.visibility = 'trip'))
) with check (
  exists (select 1 from expenses e where e.id = expense_id and (trip_role(e.trip_id) in ('owner','admin') or e.visibility = 'trip'))
);

-- Settlements: members read; sender/manager records; receiver or manager-of-guest confirms.
create policy settlements_select on settlements for select using (is_trip_member(trip_id));
create policy settlements_insert on settlements for insert with check (
  is_trip_member(trip_id) and (
    trip_role(trip_id) in ('owner','admin') or exists (
      select 1 from trip_members tm where tm.id = settlements.sender_member_id and tm.user_id = auth.uid()
    )
  )
);
create policy settlements_update on settlements for update using (
  trip_role(trip_id) in ('owner','admin') or exists (
    select 1 from trip_members tm where tm.id = settlements.receiver_member_id and tm.user_id = auth.uid()
  ) or exists (
    select 1 from trip_members tm where tm.id = settlements.sender_member_id and tm.user_id = auth.uid()
  )
) with check (is_trip_member(trip_id));

-- Shared read-only trip data
create policy activities_select on activities for select using (is_trip_member(trip_id));
create policy comments_select on comments for select using (is_trip_member(trip_id) and deleted_at is null);
create policy comments_insert on comments for insert with check (
  is_trip_member(trip_id) and exists (select 1 from trip_members tm where tm.id = comments.author_member_id and tm.user_id = auth.uid())
);
create policy reactions_select on reactions for select using (is_trip_member(trip_id));
create policy reactions_insert on reactions for insert with check (
  is_trip_member(trip_id) and exists (select 1 from trip_members tm where tm.id = reactions.member_id and tm.user_id = auth.uid())
);
create policy budgets_select on budgets for select using (is_trip_member(trip_id) and (not is_private or exists (select 1 from trip_members tm where tm.id = budgets.trip_member_id and tm.user_id = auth.uid())));
create policy budgets_write on budgets for all using (trip_role(trip_id) in ('owner','admin')) with check (trip_role(trip_id) in ('owner','admin'));
create policy reminders_select on reminders for select using (is_trip_member(trip_id));
create policy reminders_insert on reminders for insert with check (is_trip_member(trip_id));

-- User-scoped tables
create policy notifications_own on notifications for all using (recipient_user_id = auth.uid()) with check (recipient_user_id = auth.uid());
create policy user_achievements_own on user_achievements for select using (user_id = auth.uid());
create policy xp_transactions_own on xp_transactions for select using (user_id = auth.uid());
create policy achievements_read on achievements for select using (true);
create policy feedback_own on feedback for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy push_own on push_subscriptions for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy sync_own on sync_operations for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy trip_memories_select on trip_memories for select using (is_trip_member(trip_id));
create policy trip_memories_insert on trip_memories for insert with check (is_trip_member(trip_id));
create policy wrapped_own on trip_wrapped for all using (user_id = auth.uid() or (visibility = 'trip' and is_trip_member(trip_id))) with check (is_trip_member(trip_id));
create policy audit_admin_only on audit_logs for select using (trip_role(trip_id) in ('owner','admin'));
create policy games_select on game_sessions for select using (is_trip_member(trip_id));
create policy games_write on game_sessions for all using (is_trip_member(trip_id)) with check (is_trip_member(trip_id));
create policy game_participants_access on game_participants for select using (
  exists (select 1 from game_sessions gs where gs.id = game_session_id and is_trip_member(gs.trip_id))
);
create policy game_rounds_access on game_rounds for select using (
  exists (select 1 from game_sessions gs where gs.id = game_session_id and is_trip_member(gs.trip_id))
);
create policy game_results_access on game_results for select using (
  exists (select 1 from game_sessions gs where gs.id = game_session_id and is_trip_member(gs.trip_id))
);
-- game_responses and xp/achievement writes are service-role only (no participant policy).
-- Server route handlers use the service role key for validated financial writes.

-- ============================================================
-- 12. Storage buckets (private; signed URLs for receipts)
-- ============================================================
insert into storage.buckets (id, name, public) values
  ('avatars', 'avatars', true),
  ('trip-covers', 'trip-covers', true),
  ('receipts', 'receipts', false),
  ('trip-memories', 'trip-memories', false),
  ('reports', 'reports', false)
on conflict (id) do nothing;

-- ============================================================
-- 13. Achievement seed
-- ============================================================
insert into achievements (achievement_code, name, description, icon, rarity, xp_reward, is_secret) values
  ('first_adventure','First Adventure','Create or join your first trip.','🎒','common',25,false),
  ('good_samaritan','Good Samaritan','Pay for a shared group expense.','🤝','common',25,false),
  ('the_accountant','The Accountant','Add 10 valid expenses.','🧾','rare',25,false),
  ('speed_runner','Speed Runner','Complete a confirmed settlement within 10 minutes of receiving a settlement request.','⚡','rare',25,false),
  ('the_mastermind','The Mastermind','Successfully organize 5 trips.','🧠','epic',25,false),
  ('receipt_collector','Receipt Collector','Upload receipts for 10 expenses.','📸','rare',25,false),
  ('debt_destroyer','Debt Destroyer','Complete 10 confirmed settlements.','💸','epic',25,false),
  ('zero_balance_hero','Zero Balance Hero','Finish a trip with no outstanding balance.','🏆','epic',25,false),
  ('globetrotter','Globetrotter','Participate in 10 trips.','🌍','legendary',25,false),
  ('the_organizer','The Organizer','Create a trip with 10 or more members.','👑','epic',25,false),
  ('budget_guardian','Budget Guardian','Complete a trip within the planned budget.','🛡️','rare',25,false),
  ('precision_master','Precision Master','Successfully complete an item-wise split.','🎯','rare',25,false),
  ('game_night_champion','Game Night Champion','Win 5 mini-games.','🎮','epic',25,false),
  ('peacekeeper','Peacekeeper','Participate in a trip where every member successfully settles their balance.','🕊️','legendary',25,false),
  ('data_nerd','Data Nerd','Generate and download your first trip report.','📊','common',25,false),
  ('consistency_king','Consistency King','Record expenses on 5 consecutive days of an active trip.','🔥','rare',25,false),
  ('friendship_goals','Friendship Goals','Complete 5 fully settled trips with the same group of friends.','🏅','legendary',25,false),
  ('secret_chaos','Secret Chaos','A secret only true trip chaos can unlock.','🛸','secret',25,true)
on conflict (achievement_code) do nothing;
