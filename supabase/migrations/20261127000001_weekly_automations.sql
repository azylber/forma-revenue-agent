-- Weekly automations, workspace branding, import history and richer campaign fields.
-- Everything stays tenant-scoped with RLS; automatic execution still requires an owner authorization.

alter table workspaces
  add column if not exists logo_url text,
  add column if not exists brand_color text check (brand_color is null or brand_color ~ '^#[0-9a-fA-F]{6}$'),
  add column if not exists owner_display_name text,
  add column if not exists sales_system text,
  add column if not exists data_updated_at timestamptz;

alter table campaigns
  add column if not exists discount_percent int check (discount_percent is null or discount_percent between 5 and 30),
  add column if not exists media jsonb,
  add column if not exists automation_id uuid,
  add column if not exists occurrence_at timestamptz;

create table weekly_automations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  objective text not null,
  weekday int not null check (weekday between 0 and 6),
  hour int not null check (hour between 0 and 23),
  minute int not null default 0 check (minute between 0 and 59),
  segment_id text,
  segment_rule jsonb not null,
  audience_name text not null,
  template_id uuid references message_templates(id),
  coupon text,
  discount_percent int check (discount_percent is null or discount_percent between 5 and 30),
  enabled boolean not null default true,
  mode text not null default 'assistido' check (mode in ('assistido','automatico')),
  authorized_at timestamptz,
  authorized_by uuid,
  max_cost_per_run numeric(10,2) not null default 100 check (max_cost_per_run > 0),
  created_at timestamptz not null default now(),
  check (mode = 'assistido' or authorized_at is not null)
);
create index on weekly_automations (workspace_id, enabled, weekday);
alter table campaigns add constraint campaigns_automation_fk foreign key (automation_id) references weekly_automations(id) on delete set null;
-- One campaign per automation occurrence: the scheduler is idempotent at the database level too.
create unique index campaigns_one_per_occurrence on campaigns (automation_id, occurrence_at) where automation_id is not null and status <> 'cancelada';

alter table weekly_automations enable row level security;
create policy wauto_select on weekly_automations for select using (is_member(workspace_id));
create policy wauto_write on weekly_automations for all
  using (has_role(workspace_id, array['owner','admin','operator']::member_role[]))
  with check (has_role(workspace_id, array['owner','admin','operator']::member_role[]));

-- Only the owner can turn on automatic execution (or re-authorize after it was revoked).
create or replace function guard_weekly_automation() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.mode = 'automatico' and (tg_op = 'INSERT' or old.mode <> 'automatico' or old.authorized_at is distinct from new.authorized_at) then
    if not has_role(new.workspace_id, array['owner']::member_role[]) and auth.role() <> 'service_role' then
      raise exception 'only the owner can authorize automatic execution';
    end if;
    new.authorized_by := auth.uid();
    new.authorized_at := coalesce(new.authorized_at, now());
  end if;
  if new.mode = 'assistido' then
    new.authorized_at := null;
    new.authorized_by := null;
  end if;
  return new;
end $$;
create trigger weekly_automation_guard before insert or update on weekly_automations for each row execute function guard_weekly_automation();

create table customer_imports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  file_name text not null,
  source text not null,
  created_count int not null default 0,
  updated_count int not null default 0,
  skipped_count int not null default 0,
  warning_count int not null default 0,
  imported_by uuid,
  created_at timestamptz not null default now()
);
alter table customer_imports enable row level security;
create policy imports_select on customer_imports for select using (is_member(workspace_id));
create policy imports_insert on customer_imports for insert with check (has_role(workspace_id, array['owner','admin','operator']::member_role[]));

create table test_numbers (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  label text not null,
  added_by uuid,
  created_at timestamptz not null default now(),
  primary key (workspace_id, phone)
);
alter table test_numbers enable row level security;
create policy testnum_select on test_numbers for select using (is_member(workspace_id));
create policy testnum_write on test_numbers for all
  using (has_role(workspace_id, array['owner','admin']::member_role[])) with check (has_role(workspace_id, array['owner','admin']::member_role[]));
