-- Orders import (e.g. Consumer sales report). Runs as the caller (RLS: owner/admin/operator).
-- Every order must belong to a customer of the SAME workspace; rows pointing elsewhere are skipped.
-- Re-importing the same report never duplicates (unique external_id per workspace). Orders that became
-- cancelled are removed when the caller may delete (owner/admin); for others RLS turns that into a no-op.
alter table orders add column if not exists channel text, add column if not exists kind text;

create or replace function import_orders(p_ws uuid, p_rows jsonb, p_cancelled text[] default '{}') returns jsonb
language plpgsql security invoker set search_path = public as $$
declare total int; valid int; ins int; upd int; removed int;
begin
  if not has_role(p_ws, array['owner','admin','operator']::member_role[]) then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 1000 or coalesce(array_length(p_cancelled, 1), 0) > 5000 then
    raise exception 'send at most 1000 orders per call';
  end if;
  total := jsonb_array_length(p_rows);
  with src as (
    select distinct on (x.external_id) x.external_id, x.customer_id, x.ordered_at, x.total, left(x.channel, 60) as channel, left(x.kind, 60) as kind
    from jsonb_to_recordset(p_rows) as x(external_id text, customer_id uuid, ordered_at timestamptz, total numeric, channel text, kind text)
    join customers c on c.id = x.customer_id and c.workspace_id = p_ws
    where length(trim(coalesce(x.external_id, ''))) > 0 and x.total >= 0 and x.ordered_at is not null
    order by x.external_id
  ), up as (
    insert into orders as o (workspace_id, customer_id, external_id, ordered_at, total, channel, kind)
    select p_ws, s.customer_id, left(trim(s.external_id), 80), s.ordered_at, round(s.total, 2), s.channel, s.kind from src s
    on conflict (workspace_id, external_id) do update set
      customer_id = excluded.customer_id, ordered_at = excluded.ordered_at, total = excluded.total, channel = excluded.channel, kind = excluded.kind
    returning (xmax = 0) as inserted
  )
  select (select count(*) from src), count(*) filter (where inserted), count(*) filter (where not inserted) into valid, ins, upd from up;

  delete from orders where workspace_id = p_ws and external_id = any(p_cancelled);
  get diagnostics removed = row_count;

  perform log_audit(p_ws, 'orders.import', null, jsonb_build_object('rows', total, 'inserted', ins, 'updated', upd, 'skipped', total - valid, 'cancelled_removed', removed));
  return jsonb_build_object('inserted', ins, 'updated', upd, 'skipped', total - valid, 'removed', removed);
end $$;

revoke execute on function import_orders(uuid, jsonb, text[]) from anon, public;
grant execute on function import_orders(uuid, jsonb, text[]) to authenticated;
