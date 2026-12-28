-- Marketplace and paid-ad sources for Rights, all through treg (Adriano, 28/12/2026: "pode botar tds esses pra ontem").
-- `channels` holds which of them a workspace turned on. Nothing is removed: the two lists of allowed values grow, and
-- the source comparison counts every automatic source. Applied in production on 28/12/2026.
alter table rights_settings add column if not exists channels text[] not null default '{}';
alter table rights_discovery_runs drop constraint rights_discovery_runs_provider_check;
alter table rights_discovery_runs add constraint rights_discovery_runs_provider_check check (provider = any (array['mercadolivre','google_vision','apify','web_search','google_lens','google_shopping','meta_ads','amazon','tiktok_shop','shopee','mercadolivre_web','aliexpress','temu','shein','alibaba']));
alter table rights_candidates drop constraint rights_candidates_source_check;
alter table rights_candidates add constraint rights_candidates_source_check check (source = any (array['manual_upload','manual_link','mercadolivre','google_vision','apify','web_search','google_lens','google_shopping','meta_ads','amazon','tiktok_shop','shopee','mercadolivre_web','aliexpress','temu','shein','alibaba']));
-- rights_provider_stats: same body as 20261228000002, with the source filter changed to
--   source not in ('manual_upload','manual_link')
