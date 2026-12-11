-- 0011_wikidata_facts.sql: attach Wikidata to researched buildings as official facts.
--
-- A separate function, catalog.build_wikidata_facts(), adds two facts to catalog.official_facts for source
-- `wikidata_nyc`: `wikidata_qid` and `wikidata_sitelinks` (how many wiki pages link the item, a notability
-- signal). It does not touch catalog.build_official_facts() (0009/0010), so the existing facts, conflicts and
-- the SECURITY DEFINER setting are unchanged. build_official_facts() empties catalog.official_facts when it
-- runs, so `npm run db:facts` calls this function straight after it.
--
-- Match rule (BIN only, unambiguous only): the Wikidata item has exactly one BIN, no other item has that BIN,
-- and the researched building matches no other item. A shared BIN, an item that covers several BINs (a
-- complex) or a building that would match two items is skipped, not guessed. Nothing is written to building
-- records or conflicts.

create function catalog.build_wikidata_facts() returns bigint
language plpgsql as $$
declare n bigint;
begin
  delete from catalog.official_facts where source = 'wikidata_nyc';

  insert into catalog.official_facts (building_id, field, value, scope, approximate, source, source_key, load_id, retrieved_at, join_basis)
  with bins as (
    select i.building_id, i.value as bin from catalog.building_identifiers i where i.scheme = 'bin'
  ),
  wd_bins as (
    select r.key, r.data, r.last_changed_load as load_id, r.data -> 'bin' ->> 0 as bin
    from raw.rows r
    where r.source = 'wikidata_nyc' and r.removed_in_load is null
      and jsonb_array_length(coalesce(r.data -> 'bin', '[]'::jsonb)) = 1
  ),
  pairs as (
    select b.building_id, w.key, w.data, w.load_id
    from bins b join wd_bins w on w.bin = b.bin
    where (select count(*) from wd_bins x where x.bin = b.bin) = 1
  ),
  wd as (
    select * from pairs p where (select count(distinct q.key) from pairs q where q.building_id = p.building_id) = 1
  ),
  facts as (
    select building_id, 'wikidata_qid' field, to_jsonb(key) v, key, load_id from wd
    union all
    select building_id, 'wikidata_sitelinks', to_jsonb(catalog.as_int(data ->> 'sitelinks')), key, load_id
    from wd where catalog.as_int(data ->> 'sitelinks') is not null
  )
  select f.building_id, f.field, f.v, 'building', false, 'wikidata_nyc', f.key, f.load_id, l.retrieved_at, 'bin (unique in Wikidata)'
  from facts f join raw.loads l on l.id = f.load_id;

  select count(*) into n from catalog.official_facts where source = 'wikidata_nyc';
  return n;
end $$;

-- Same arrangement as 0010: runs with the owner's rights, callable by the monthly refresh login only.
alter function catalog.build_wikidata_facts() security definer set search_path = pg_catalog, catalog, raw, pg_temp;
revoke all on function catalog.build_wikidata_facts() from public;
grant execute on function catalog.build_wikidata_facts() to catalog_ingest;
