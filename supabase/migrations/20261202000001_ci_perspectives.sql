-- Contract Intelligence: analysis perspective (incl. impartial), optional concerns, and AI analysis kept per perspective.
-- Objective differences (result.pairs) never change with the perspective; only the interpretation does.
alter table ci_comparisons drop constraint if exists ci_comparisons_side_check;
alter table ci_comparisons add constraint ci_comparisons_side_check check (side in ('supplier', 'client', 'neutral'));
alter table ci_comparisons add column if not exists concerns text check (concerns is null or char_length(concerns) <= 1000);
alter table ci_comparisons add column if not exists focus text[] not null default '{}'
  check (focus <@ array['pagamentos','multas','responsabilidades','reajustes','rescisao','prazos','confidencialidade']::text[]);
-- { "<perspective>": { "explanation": text, "citations": [...], "model": text, "at": timestamptz } }, written by the server only.
alter table ci_comparisons add column if not exists explanations jsonb not null default '{}'::jsonb;
-- Existing AI explanations belong to the perspective they were written for.
update ci_comparisons set explanations = jsonb_build_object(side, jsonb_build_object('explanation', explanation, 'citations', citations, 'model', model, 'at', created_at))
  where explanation is not null and explanations = '{}'::jsonb;
