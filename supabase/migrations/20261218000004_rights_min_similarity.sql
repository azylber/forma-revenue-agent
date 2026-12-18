-- Minimum image similarity (percent) a finding needs to show in the review queue, per brand. Display filter only: nothing is deleted.
alter table rights_settings add column if not exists min_similarity integer not null default 60 check (min_similarity between 60 and 100);
