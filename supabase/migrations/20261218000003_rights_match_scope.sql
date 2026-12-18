-- How strict Ivo is about what goes to review, per brand: 'strict' keeps only identical and partial image matches
-- (and pages that contain them); 'broad' also keeps "visually similar" images. Default keeps today's behaviour.
alter table rights_settings add column if not exists match_scope text not null default 'broad' check (match_scope in ('strict','broad'));
