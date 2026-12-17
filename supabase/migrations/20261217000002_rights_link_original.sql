-- Rights: a person may link the original catalog image to a finding that has none ("incomplete evidence").
-- Everything else about a finding stays server-only, exactly as before. The link is allowed once, only to an image of
-- the same workspace, and the product must be the one that image belongs to. An existing link cannot be changed.
create or replace function guard_user_updates() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.role() = 'service_role' then return new; end if;
  if tg_table_name = 'rights_candidates' then
    if (new.source, new.url, new.title, new.seller, new.price, new.image_url, new.storage_path, new.sha256, new.pdq, new.embedding, new.raw, new.workspace_id,
        new.match_type, new.last_seen_at, new.logo, new.discovery_run_id, new.created_at)
       is distinct from (old.source, old.url, old.title, old.seller, old.price, old.image_url, old.storage_path, old.sha256, old.pdq, old.embedding, old.raw, old.workspace_id,
        old.match_type, old.last_seen_at, old.logo, old.discovery_run_id, old.created_at)
    then raise exception 'only the review decision of a finding can be changed'; end if;
    if (new.asset_id, new.asset_image_id) is distinct from (old.asset_id, old.asset_image_id) then
      if old.asset_image_id is not null or new.asset_image_id is null
         or not exists (select 1 from rights_asset_images i where i.id = new.asset_image_id and i.workspace_id = new.workspace_id and i.asset_id = new.asset_id)
      then raise exception 'the original image can only be linked once, to an image of your own catalog'; end if;
    end if;
    if new.investigation_id is distinct from old.investigation_id and new.investigation_id is not null
       and not exists (select 1 from rights_investigations i where i.id = new.investigation_id and i.workspace_id = new.workspace_id)
    then raise exception 'investigation not found'; end if;
    if (new.status, new.review_reason) is distinct from (old.status, old.review_reason) then new.reviewed_by := auth.uid(); new.reviewed_at := now();
    else new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at; end if;
  elsif tg_table_name = 'rights_drafts' then
    if (new.investigation_id, new.workspace_id, new.model, new.created_at) is distinct from (old.investigation_id, old.workspace_id, old.model, old.created_at)
    then raise exception 'draft origin cannot be changed'; end if;
    if new.model is not null and new.body is distinct from old.body and new.status <> 'draft' then raise exception 'edit the draft before approving it'; end if;
    if new.status = 'approved' and old.status <> 'approved' then new.approved_by := auth.uid(); new.approved_at := now(); end if;
    if new.status = 'sent_manually' and old.status <> 'approved' then raise exception 'a draft must be approved first'; end if;
  elsif tg_table_name = 'ci_documents' then
    if (new.storage_path, new.sha256, new.bytes, new.mime, new.workspace_id, new.extraction_status, new.extraction_method, new.pages)
       is distinct from (old.storage_path, old.sha256, old.bytes, old.mime, old.workspace_id, old.extraction_status, old.extraction_method, old.pages)
    then raise exception 'only the title of a document can be changed'; end if;
  elsif tg_table_name = 'rights_investigations' then
    if (new.candidate_id, new.workspace_id, new.opened_by, new.created_at) is distinct from (old.candidate_id, old.workspace_id, old.opened_by, old.created_at)
    then raise exception 'the origin of an investigation cannot be changed'; end if;
    if new.assigned_to is not null and new.assigned_to is distinct from old.assigned_to
       and not exists (select 1 from workspace_members m where m.workspace_id = new.workspace_id and m.user_id = new.assigned_to)
    then raise exception 'assignee must be a member of this workspace'; end if;
  end if;
  return new;
end $$;
