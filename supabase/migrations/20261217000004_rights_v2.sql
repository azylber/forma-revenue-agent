-- Rights V2: text web search as a discovery source, wider allowlist scopes, brand profile and risk weights.
-- Only widens what is accepted and adds columns with defaults: no existing row changes.
alter table rights_candidates drop constraint rights_candidates_source_check,
  add constraint rights_candidates_source_check check (source = any (array['manual_upload','manual_link','mercadolivre','google_vision','apify','web_search']));
alter table rights_discovery_runs drop constraint rights_discovery_runs_provider_check,
  add constraint rights_discovery_runs_provider_check check (provider = any (array['mercadolivre','google_vision','apify','web_search']));
alter table rights_authorized drop constraint rights_authorized_kind_check,
  add constraint rights_authorized_kind_check check (kind = any (array['domain','seller','url','social']));
alter table rights_settings
  add column if not exists brand jsonb not null default '{}'::jsonb check (pg_column_size(brand) < 20000),
  add column if not exists risk_weights jsonb not null default '{}'::jsonb check (pg_column_size(risk_weights) < 2000),
  add column if not exists use_web_search boolean not null default false,
  add column if not exists web_queries_per_scan integer not null default 5 check (web_queries_per_scan between 1 and 30),
  add column if not exists scan_frequency text not null default 'weekly' check (scan_frequency in ('weekly','daily'));
