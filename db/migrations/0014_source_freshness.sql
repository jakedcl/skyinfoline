-- Public "last refreshed" dates for the Sources page. Exposes only source name, the publisher's own
-- update stamp and our last successful load time; nothing else from raw.loads.
create or replace function catalog.source_freshness()
returns table (source text, source_updated_at timestamptz, refreshed_at timestamptz)
language sql stable security definer set search_path = pg_catalog, raw, pg_temp as $$
  select distinct on (l.source) l.source, l.source_updated_at, l.finished_at
  from raw.loads l where l.status = 'succeeded' and l.finished_at is not null
  order by l.source, l.finished_at desc
$$;
revoke all on function catalog.source_freshness() from public;
grant execute on function catalog.source_freshness() to site_reader, catalog_reader, catalog_agent;
