-- Rights: recover the catalog image of findings recorded before each finding stored it.
-- The scan that produced a finding searched with one known catalog image (rights_discovery_runs.asset_image_id),
-- so the association is certain. Only empty fields are filled; nothing existing is replaced and nothing is deleted.
update rights_candidates c
   set asset_image_id = r.asset_image_id,
       asset_id = coalesce(c.asset_id, r.asset_id, (select i.asset_id from rights_asset_images i where i.id = r.asset_image_id))
  from rights_discovery_runs r
 where c.discovery_run_id = r.id
   and c.workspace_id = r.workspace_id
   and c.asset_image_id is null
   and r.asset_image_id is not null
   and exists (select 1 from rights_asset_images i where i.id = r.asset_image_id and i.workspace_id = c.workspace_id);
