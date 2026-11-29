-- Site assistant menu refreshed daily from the business's public site. Server-only (service role): RLS on, no policies.
create table if not exists widget_catalogs (
  client text primary key check (client ~ '^[a-z0-9-]{2,40}$'),
  products jsonb,                       -- last menu that passed the checks (what the widget shows)
  fetched_at timestamptz,               -- when that menu was read from the site
  checked_at timestamptz,               -- last refresh attempt
  status text not null default 'ok' check (status in ('ok','held')),
  problems jsonb not null default '[]', -- why the last attempt was not published
  changes jsonb not null default '[]'   -- what changed in the last attempt (prices, new/removed dishes, tags)
);
alter table widget_catalogs enable row level security;
revoke all on widget_catalogs from anon, authenticated;
