-- 0018_wikidata_explicit_unique.sql: a reviewed Wikidata link must be one-to-one.
-- Buildings added by rule cite their Wikidata item too, and a complex with two footprints (Knickerbocker
-- Village) cites the same item twice; such an item is now left unattached, as the BIN match already did.

create or replace function catalog.build_wikidata_facts() returns bigint
language plpgsql as $$
declare n bigint;
begin
  delete from catalog.official_facts where source = 'wikidata_nyc';

  insert into catalog.official_facts (building_id, field, value, scope, approximate, source, source_key, load_id, retrieved_at, join_basis)
  with explicit as (
    select distinct on (e.building_id) e.building_id, r.key, r.data, r.last_changed_load as load_id
    from catalog.evidence e join raw.rows r on r.source = 'wikidata_nyc' and r.removed_in_load is null and r.key = e.locator
    where e.source_id = 'WIKIDATA' and e.locator ~ '^Q[0-9]+$'
      -- an item cited by two buildings (two footprints of one complex) is not a one-to-one link
      and (select count(distinct x.building_id) from catalog.evidence x where x.source_id = 'WIKIDATA' and x.locator = e.locator) = 1
    order by e.building_id, e.id
  ),
  bins as (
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
  unique_pairs as (
    select * from pairs p where (select count(distinct q.key) from pairs q where q.building_id = p.building_id) = 1
  ),
  by_bin as (
    select u.* from unique_pairs u join catalog.buildings b on b.id = u.building_id
    where not exists (
        select 1 from catalog.building_names o
        where o.building_id <> u.building_id and lower(o.name) = lower(u.data ->> 'label')
          and not exists (select 1 from catalog.building_names s where s.building_id = u.building_id and lower(s.name) = lower(u.data ->> 'label')))
      and not (
        b.built_year is not null and (u.data -> 'inception' ->> 'date') ~ '^[0-9]{4}'
        and abs(b.built_year - left(u.data -> 'inception' ->> 'date', 4)::int) > 40
        and coalesce((select max(similarity(lower(s.name), lower(u.data ->> 'label'))) from catalog.building_names s where s.building_id = u.building_id), 0) < 0.3)
      and u.building_id not in (select building_id from explicit)
      and u.key not in (select key from explicit)
  ),
  wd as (
    select building_id, key, data, load_id, 'reviewed link (evidence cites the item)' basis from explicit
    union all
    select building_id, key, data, load_id, 'bin (unique in Wikidata)' from by_bin
  ),
  facts as (
    select building_id, 'wikidata_qid' field, to_jsonb(key) v, key, load_id, basis from wd
    union all
    select building_id, 'wikidata_sitelinks', to_jsonb(catalog.as_int(data ->> 'sitelinks')), key, load_id, basis
    from wd where catalog.as_int(data ->> 'sitelinks') is not null
    union all
    select building_id, 'wikidata_label', to_jsonb(data ->> 'label'), key, load_id, basis
    from wd where coalesce(data ->> 'label', '') <> '' and data ->> 'label' !~ '^Q[0-9]+$'
  )
  select f.building_id, f.field, f.v, 'building', false, 'wikidata_nyc', f.key, f.load_id, l.retrieved_at, f.basis
  from facts f join raw.loads l on l.id = f.load_id;

  select count(*) into n from catalog.official_facts where source = 'wikidata_nyc';
  return n;
end $$;

alter function catalog.build_wikidata_facts() security definer set search_path = pg_catalog, catalog, raw, public, pg_temp;
revoke all on function catalog.build_wikidata_facts() from public;
grant execute on function catalog.build_wikidata_facts() to catalog_ingest;
