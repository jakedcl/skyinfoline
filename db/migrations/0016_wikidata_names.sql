-- 0016_wikidata_names.sql: better Wikidata matching, and the item's English label as a fact.
--
-- A Wikidata item is matched to a building by a shared BIN (0011). A BIN can outlive a building: a new tower
-- built on or around an older one keeps its number (Henry Miller's Theater sits inside the Bank of America
-- Tower; the B.F. Goodrich Building inside Central Park Tower). Such a pairing is now dropped when either
--   (a) the item's label is the name of a different building in the catalog, or
--   (b) the years disagree by more than 40 and no name of the building resembles the label.
-- The label itself becomes the fact `wikidata_label`, so the site can show and search the common name
-- ("40 Wall Street" for the Manhattan Company Building). Nothing is written to building records.

create or replace function catalog.build_wikidata_facts() returns bigint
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
  unique_pairs as (
    select * from pairs p where (select count(distinct q.key) from pairs q where q.building_id = p.building_id) = 1
  ),
  wd as (
    select u.* from unique_pairs u join catalog.buildings b on b.id = u.building_id
    where not exists (
        -- (a) the label names another building in the catalog
        select 1 from catalog.building_names o
        where o.building_id <> u.building_id and lower(o.name) = lower(u.data ->> 'label')
          and not exists (select 1 from catalog.building_names s where s.building_id = u.building_id and lower(s.name) = lower(u.data ->> 'label')))
      and not (
        -- (b) years far apart and no similar name
        b.built_year is not null and (u.data -> 'inception' ->> 'date') ~ '^[0-9]{4}'
        and abs(b.built_year - left(u.data -> 'inception' ->> 'date', 4)::int) > 40
        and coalesce((select max(similarity(lower(s.name), lower(u.data ->> 'label'))) from catalog.building_names s where s.building_id = u.building_id), 0) < 0.3)
  ),
  facts as (
    select building_id, 'wikidata_qid' field, to_jsonb(key) v, key, load_id from wd
    union all
    select building_id, 'wikidata_sitelinks', to_jsonb(catalog.as_int(data ->> 'sitelinks')), key, load_id
    from wd where catalog.as_int(data ->> 'sitelinks') is not null
    union all
    select building_id, 'wikidata_label', to_jsonb(data ->> 'label'), key, load_id
    from wd where coalesce(data ->> 'label', '') <> '' and data ->> 'label' !~ '^Q[0-9]+$'
  )
  select f.building_id, f.field, f.v, 'building', false, 'wikidata_nyc', f.key, f.load_id, l.retrieved_at, 'bin (unique in Wikidata)'
  from facts f join raw.loads l on l.id = f.load_id;

  select count(*) into n from catalog.official_facts where source = 'wikidata_nyc';
  return n;
end $$;

-- create or replace resets these; re-apply (same arrangement as 0011).
alter function catalog.build_wikidata_facts() security definer set search_path = pg_catalog, catalog, raw, public, pg_temp;
revoke all on function catalog.build_wikidata_facts() from public;
grant execute on function catalog.build_wikidata_facts() to catalog_ingest;
