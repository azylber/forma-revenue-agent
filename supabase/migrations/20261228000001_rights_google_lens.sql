-- Google Lens (reverse image search through treg) as a discovery source for Rights. Adriano, 28/12/2026.
-- Off per workspace until turned on in the scan settings. Nothing is removed: the two lists of allowed values grow.
alter table rights_settings add column if not exists use_google_lens boolean not null default false;
alter table rights_discovery_runs drop constraint rights_discovery_runs_provider_check;
alter table rights_discovery_runs add constraint rights_discovery_runs_provider_check check (provider = any (array['mercadolivre','google_vision','apify','web_search','google_lens']));
alter table rights_candidates drop constraint rights_candidates_source_check;
alter table rights_candidates add constraint rights_candidates_source_check check (source = any (array['manual_upload','manual_link','mercadolivre','google_vision','apify','web_search','google_lens']));
