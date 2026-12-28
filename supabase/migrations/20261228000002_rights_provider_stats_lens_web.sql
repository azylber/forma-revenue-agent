-- Source comparison (Rights reports) now also counts Google Lens and web search. Adriano, 28/12/2026.
-- Same function as before with two more sources in the list; applied in production on 28/12/2026.
create or replace function public.rights_provider_stats(p_ws uuid)
 returns table(provider text, findings integer, unique_findings integer, overlap integer, confirmed integer, dismissed integer, decided integer, precision_pct numeric, cost_usd numeric, cost_per_confirmed numeric)
 language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if not agent_enabled(p_ws, 'rights') then raise exception 'agent not enabled for this workspace'; end if;
  return query
  with c as (select source, url, status from rights_candidates where workspace_id = p_ws and source in ('google_vision','google_lens','web_search','mercadolivre','apify')),
  multi as (select url from c where url is not null group by url having count(distinct source) > 1),
  costs as (select r.provider p, coalesce(sum(r.cost_usd), 0) usd from rights_discovery_runs r where r.workspace_id = p_ws group by r.provider)
  select x.source, count(*)::int,
    (count(*) filter (where x.url is null or x.url not in (select url from multi)))::int,
    (count(*) filter (where x.url in (select url from multi)))::int,
    (count(*) filter (where x.status in ('confirmed','investigating')))::int,
    (count(*) filter (where x.status in ('dismissed','authorized')))::int,
    (count(*) filter (where x.status in ('confirmed','investigating','dismissed','authorized')))::int,
    case when count(*) filter (where x.status in ('confirmed','investigating','dismissed','authorized')) = 0 then null
      else round(100.0 * count(*) filter (where x.status in ('confirmed','investigating')) / count(*) filter (where x.status in ('confirmed','investigating','dismissed','authorized')), 1) end,
    coalesce((select usd from costs where p = x.source), 0),
    case when count(*) filter (where x.status in ('confirmed','investigating')) = 0 then null
      else round(coalesce((select usd from costs where p = x.source), 0) / count(*) filter (where x.status in ('confirmed','investigating')), 4) end
  from c x group by x.source;
end $function$;
