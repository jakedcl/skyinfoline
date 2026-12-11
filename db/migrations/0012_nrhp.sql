-- 0012_nrhp.sql: attach National Register of Historic Places listings to researched buildings.
--
-- The raw source `nrhp_nyc` (National Park Service, 826 mapped points for 815 listings in the five boroughs) is loaded
-- by scripts/ingest.mjs. This migration adds:
--   * catalog.norm_addr / catalog.norm_name: simple normalizers for street addresses and building names.
--   * catalog.nrhp_candidates: every possible pairing of an NRHP listing with a researched building, with a
--     verdict. Only verdict 'match' becomes a fact; every other verdict says why not and is the review list.
--   * a new build_official_facts() that adds the fact `nrhp_listing` {ref_number, name, listed, category, url}.
--
-- Safe-match rule (never guess):
--   1. the building carries the listing's reference number as an identifier (scheme 'nrhp'), or
--   2. the NRHP address, normalized, equals one of the building's street addresses in the same borough AND
--      at least one of the building's names is similar enough to the NRHP name (trigram similarity >= 0.5)
--      AND the numbers in the two names do not contradict each other (Public School 11 is not Public School 91)
--      AND (if both have a point) they are within 2 km of each other,
--   and the pairing is one-to-one: the listing matches exactly one building and the building exactly one
--   listing. Districts, removed listings and listings without a street-style address are never attached.

create function catalog.norm_addr(t text) returns text language plpgsql immutable as $$
declare s text := lower(coalesce(t, ''));
begin
  s := regexp_replace(s, '[.,]', '', 'g');
  s := regexp_replace(s, '(\d+)(st|nd|rd|th)\y', '\1', 'g');
  s := regexp_replace(s, '\y(avenue|ave)\y', 'ave', 'g');
  s := regexp_replace(s, '\y(street|st)\y', 'st', 'g');
  s := regexp_replace(s, '\y(boulevard|blvd)\y', 'blvd', 'g');
  s := regexp_replace(s, '\y(place|pl)\y', 'pl', 'g');
  s := regexp_replace(s, '\y(road|rd)\y', 'rd', 'g');
  s := regexp_replace(s, '\y(drive|dr)\y', 'dr', 'g');
  s := regexp_replace(s, '\yeast\y', 'e', 'g');
  s := regexp_replace(s, '\ywest\y', 'w', 'g');
  return btrim(regexp_replace(s, '\s+', ' ', 'g'));
end $$;

create function catalog.norm_name(t text) returns text language sql immutable as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(lower(coalesce(t, '')),
    '&', ' and ', 'g'), '\ysaint\y', 'st', 'g'), '[^a-z0-9 ]', ' ', 'g'), '\y(the)\y|\s+', ' ', 'g'))
$$;

-- The numbers in a name, as a sorted array (empty when there are none).
create function catalog.name_numbers(t text) returns text[] language sql immutable as $$
  select coalesce(array_agg(m[1] order by m[1]), '{}') from regexp_matches(coalesce(t, ''), '(\d+)', 'g') m
$$;

create view catalog.nrhp_candidates as
with n as (
  select r.key as source_key, r.last_changed_load as load_id, r.data ->> 'ref_number' as ref_number, r.data ->> 'name' as name,
         r.data ->> 'category' as category, r.data ->> 'borough' as borough, r.data ->> 'status' as status,
         regexp_replace(r.data ->> 'listed', '-$', '') as listed, r.data ->> 'npgallery_url' as url,
         r.data ->> 'address' as address, catalog.norm_addr(r.data ->> 'address') as addr,
         (r.data ->> 'lon')::numeric as lon, (r.data ->> 'lat')::numeric as lat
  from raw.rows r where r.source = 'nrhp_nyc' and r.removed_in_load is null
),
addr as (
  select distinct a.building_id, catalog.norm_addr(a.text) as addr, b.borough
  from catalog.building_addresses a join catalog.buildings b on b.id = a.building_id
  where a.text ~ '^\s*\d'
),
pairs as (
  select n.source_key, n.ref_number, a.building_id, 'address+borough' as basis
  from n join addr a on a.addr = n.addr and a.borough = n.borough where n.addr ~ '^\d'
  union all
  select n.source_key, n.ref_number, i.building_id, 'nrhp reference identifier'
  from n join catalog.building_identifiers i on i.scheme = 'nrhp' and i.value = n.ref_number
),
-- One row per (listing, building); a listing with several mapped points keeps its lowest key.
cand as (
  select distinct on (p.ref_number, p.building_id) p.source_key, p.ref_number, p.building_id, p.basis
  from pairs p order by p.ref_number, p.building_id, (p.basis = 'nrhp reference identifier') desc, p.source_key
),
scored as (
  select c.*, n.name, n.category, n.status, n.listed, n.url, n.load_id, n.address,
         count(*) over (partition by c.ref_number) as buildings_for_listing,
         count(*) over (partition by c.building_id) as listings_for_building,
         exists (select 1 from catalog.building_names bn
                 where similarity(catalog.norm_name(n.name), catalog.norm_name(bn.name)) >= 0.5
                   and (catalog.name_numbers(n.name) = '{}' or catalog.name_numbers(bn.name) = '{}'
                        or catalog.name_numbers(n.name) = catalog.name_numbers(bn.name))) as name_agrees,
         (select st_distance(b.point::geography, st_setsrid(st_makepoint(n.lon, n.lat), 4326)::geography)
            from catalog.buildings b where b.id = c.building_id and b.point is not null and n.lon is not null) as distance_m
  from cand c join n on n.source_key = c.source_key
)
select source_key, ref_number, building_id, name, category, listed, url, load_id, address, basis, name_agrees, round(distance_m) as distance_m,
       buildings_for_listing, listings_for_building,
       case
         when status is distinct from 'Listed' then 'not attached: listing removed or not current'
         when category = 'district' then 'not attached: a historic district is not a building'
         when buildings_for_listing > 1 then 'review: the listing matches ' || buildings_for_listing || ' buildings'
         when listings_for_building > 1 then 'review: the building matches ' || listings_for_building || ' listings'
         when basis = 'address+borough' and not name_agrees then 'review: address matches but the names differ'
         when basis = 'address+borough' and distance_m > 2000 then 'review: address and name match but the points are over 2 km apart'
         else 'match'
       end as verdict
from scored;

create or replace function catalog.build_official_facts() returns table (facts bigint, open_conflicts bigint)
language plpgsql as $$
begin
  create temporary table f on commit drop as
  with bins as (
    select i.building_id, i.value as bin from catalog.building_identifiers i where i.scheme = 'bin'
  ),
  fp as (
    select b.building_id, r.key, r.data, r.last_changed_load as load_id
    from bins b join raw.rows r on r.source = 'footprints' and r.key = b.bin and r.removed_in_load is null
  ),
  lot as (
    select fp.building_id, p.key, p.data, p.last_changed_load as load_id
    from fp join raw.rows p on p.source = 'pluto' and p.key = fp.data ->> 'base_bbl' and p.removed_in_load is null
  ),
  lpc_counts as (
    select data ->> 'bin' as bin, count(*) n from raw.rows where source = 'lpc_buildings' and removed_in_load is null group by 1
  ),
  lpc as (
    select b.building_id, r.key, r.data, r.last_changed_load as load_id
    from bins b
    join lpc_counts c on c.bin = b.bin and c.n = 1
    join raw.rows r on r.source = 'lpc_buildings' and r.data ->> 'bin' = b.bin and r.removed_in_load is null
  ),
  des as (
    select b.building_id, r.key, r.data, r.last_changed_load as load_id
    from bins b join raw.rows r on r.source = 'lpc_designations' and r.data ->> 'bin_number' = b.bin
      and r.removed_in_load is null and r.data ->> 'most_curre' = '1'
  ),
  site as (
    select distinct on (d.building_id, s.key) d.building_id, s.key, s.data, s.last_changed_load as load_id
    from des d join raw.rows s on s.source = 'lpc_landmark_sites' and s.data ->> 'lpc_lpnumb' = d.data ->> 'lp_number'
      and s.removed_in_load is null
  ),
  facts as (
    -- footprints: building facts
    select building_id, 'point' field, jsonb_build_object('lon', (data -> 'centroid' ->> 'lon')::numeric, 'lat', (data -> 'centroid' ->> 'lat')::numeric) v,
           'building' scope, false approx, 'footprints' src, key, load_id, 'bin' basis
      from fp where data -> 'centroid' ->> 'lon' is not null
    union all select building_id, 'roof_height_ft', to_jsonb(catalog.as_num(data ->> 'height_roof')), 'building', false, 'footprints', key, load_id, 'bin'
      from fp where catalog.as_num(data ->> 'height_roof') > 0
    union all select building_id, 'construction_year', to_jsonb(catalog.as_int(data ->> 'construction_year')), 'building', true, 'footprints', key, load_id, 'bin'
      from fp where catalog.as_int(data ->> 'construction_year') > 0
    union all select building_id, 'footprint_status', to_jsonb(data ->> 'last_status_type'), 'building', false, 'footprints', key, load_id, 'bin'
      from fp where data ->> 'last_status_type' is not null
    union all select building_id, 'bbl', to_jsonb(data ->> 'base_bbl'), 'building', false, 'footprints', key, load_id, 'bin'
      from fp where data ->> 'base_bbl' is not null
    -- PLUTO: lot facts
    union all select building_id, 'year_built', to_jsonb(catalog.as_int(data ->> 'yearbuilt')), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where catalog.as_int(data ->> 'yearbuilt') not in (0, 1900)
    union all select building_id, 'floors', to_jsonb(catalog.as_num(data ->> 'numfloors')), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where catalog.as_num(data ->> 'numfloors') > 0
    union all select building_id, 'buildings_on_lot', to_jsonb(catalog.as_int(data ->> 'numbldgs')), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where data ->> 'numbldgs' is not null
    union all select building_id, 'land_use', to_jsonb(data ->> 'landuse'), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where data ->> 'landuse' is not null
    union all select building_id, 'building_class', to_jsonb(data ->> 'bldgclass'), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where data ->> 'bldgclass' is not null
    union all select building_id, 'zoning', to_jsonb(data ->> 'zonedist1'), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where data ->> 'zonedist1' is not null
    union all select building_id, 'lot_area_sqft', to_jsonb(catalog.as_num(data ->> 'lotarea')), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where catalog.as_num(data ->> 'lotarea') > 0
    union all select building_id, 'building_area_sqft', to_jsonb(catalog.as_num(data ->> 'bldgarea')), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where catalog.as_num(data ->> 'bldgarea') > 0
    union all select building_id, 'residential_units', to_jsonb(catalog.as_int(data ->> 'unitsres')), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where catalog.as_int(data ->> 'unitsres') > 0
    union all select building_id, 'historic_district', to_jsonb(data ->> 'histdist'), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where data ->> 'histdist' is not null
    union all select building_id, 'landmark', to_jsonb(data ->> 'landmark'), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where data ->> 'landmark' is not null
    -- LPC building database: building facts (only when the BIN has exactly one LPC row)
    union all select building_id, 'architect_as_recorded', to_jsonb(catalog.lpc_text(data ->> 'arch_build')), 'building', false, 'lpc_buildings', key, load_id, 'bin (unique in LPC)'
      from lpc where catalog.lpc_text(data ->> 'arch_build') is not null
    union all select building_id, 'style', to_jsonb(catalog.lpc_text(data ->> 'style_prim')), 'building', false, 'lpc_buildings', key, load_id, 'bin (unique in LPC)'
      from lpc where catalog.lpc_text(data ->> 'style_prim') is not null
    union all select building_id, 'original_use', to_jsonb(catalog.lpc_text(data ->> 'use_orig')), 'building', false, 'lpc_buildings', key, load_id, 'bin (unique in LPC)'
      from lpc where catalog.lpc_text(data ->> 'use_orig') is not null
    union all select building_id, 'construction_date', jsonb_build_object('low', catalog.as_int(data ->> 'date_low'), 'high', catalog.as_int(data ->> 'date_high'), 'text', data ->> 'date_combo', 'circa', data ->> 'circa' = '1'),
           'building', data ->> 'circa' = '1', 'lpc_buildings', key, load_id, 'bin (unique in LPC)'
      from lpc where catalog.as_int(data ->> 'date_low') > 0
    union all select building_id, 'lpc_historic_district', to_jsonb(catalog.lpc_text(data ->> 'hist_dist')), 'building', false, 'lpc_buildings', key, load_id, 'bin (unique in LPC)'
      from lpc where catalog.lpc_text(data ->> 'hist_dist') is not null
    union all select building_id, 'primary_material', to_jsonb(catalog.lpc_text(data ->> 'mat_prim')), 'building', false, 'lpc_buildings', key, load_id, 'bin (unique in LPC)'
      from lpc where catalog.lpc_text(data ->> 'mat_prim') is not null
    -- LPC designations: every current designation that covers this BIN (an individual landmark, a historic
    -- district, an interior). Joined on BIN only.
    union all select building_id, 'lpc_designation', jsonb_strip_nulls(jsonb_build_object(
             'lp_number', data ->> 'lp_number', 'name', data ->> 'lm_name', 'type', data ->> 'lm_type',
             'status', data ->> 'status', 'designated', left(data ->> 'desdate', 10))),
           'building', false, 'lpc_designations', key, load_id, 'bin'
      from des
    union all select building_id, 'designation_report_url', to_jsonb(data ->> 'url_report'), 'building', false, 'lpc_landmark_sites', key, load_id, 'lp number via designation'
      from site where data ->> 'url_report' like 'http%'
    -- National Register of Historic Places: a listing is attached only when catalog.nrhp_candidates says
    -- 'match' (see that view for the rules). Everything else is left for a person to review.
    union all select building_id, 'nrhp_listing', jsonb_build_object('ref_number', ref_number, 'name', name, 'listed', listed, 'category', category, 'url', url),
           'building', false, 'nrhp_nyc', source_key, load_id, basis
      from catalog.nrhp_candidates where verdict = 'match'
  )
  select f.building_id, f.field, f.v, f.scope, f.approx, f.src, f.key, f.load_id, l.retrieved_at, f.basis
  from facts f join raw.loads l on l.id = f.load_id;

  truncate catalog.official_facts;
  insert into catalog.official_facts (building_id, field, value, scope, approximate, source, source_key, load_id, retrieved_at, join_basis)
  select * from f;

  -- Conflicts, recomputed from scratch, then merged with the review history.
  create temporary table c on commit drop as
  with cur as (
    select b.id, b.status, b.built_year, b.roof_height_ft, b.borough,
           catalog.as_num(b.profile -> 'measurements' -> 'floor_counts' -> 0 ->> 'value') as floors
    from catalog.buildings b where b.entity_kind = 'building'
  ),
  single_lot as (
    select building_id from catalog.official_facts where field = 'buildings_on_lot' and value = '1'::jsonb
  )
  -- Year built: researched year vs PLUTO, only for lots holding one building, more than 5 years apart.
  select cur.id building_id, 'built_year' field, 'pluto' source, to_jsonb(cur.built_year) curated, o.value official,
         format('Researched %s, PLUTO year built %s (lot with one building)', cur.built_year, o.value) detail
  from cur join catalog.official_facts o on o.building_id = cur.id and o.field = 'year_built'
  where cur.built_year is not null and cur.id in (select building_id from single_lot)
    and abs(cur.built_year - (o.value #>> '{}')::int) > 5
  union all
  -- Year built: researched year outside the LPC date range (5 years of slack).
  select cur.id, 'built_year', 'lpc_buildings', to_jsonb(cur.built_year), o.value,
         format('Researched %s, LPC building database %s', cur.built_year, o.value ->> 'text')
  from cur join catalog.official_facts o on o.building_id = cur.id and o.field = 'construction_date'
  where cur.built_year is not null
    and (cur.built_year < (o.value ->> 'low')::int - 5 or cur.built_year > coalesce(nullif((o.value ->> 'high')::int, 0), (o.value ->> 'low')::int) + 5)
  union all
  -- Roof height: researched vs current footprint, more than 5 ft and 5% apart (a changed or replaced building).
  select cur.id, 'roof_height_ft', 'footprints', to_jsonb(cur.roof_height_ft), o.value,
         format('Researched %s ft, footprint %s ft', cur.roof_height_ft, o.value)
  from cur join catalog.official_facts o on o.building_id = cur.id and o.field = 'roof_height_ft'
  where cur.roof_height_ft is not null
    and abs(cur.roof_height_ft - (o.value #>> '{}')::numeric) > greatest(5, 0.05 * cur.roof_height_ft)
  union all
  -- Floors: researched vs PLUTO, one-building lots only, more than one floor apart.
  select cur.id, 'floors', 'pluto', to_jsonb(cur.floors), o.value,
         format('Researched %s floors, PLUTO %s', cur.floors, o.value)
  from cur join catalog.official_facts o on o.building_id = cur.id and o.field = 'floors'
  where cur.floors is not null and cur.id in (select building_id from single_lot)
    and abs(cur.floors - (o.value #>> '{}')::numeric) > 1
  union all
  -- Status: researched as standing, has a BIN, but the BIN is missing from the loaded footprints of its borough.
  select cur.id, 'status', 'footprints', to_jsonb(cur.status), 'null'::jsonb,
         'Researched as standing, but its BIN is not in the current building footprints'
  from cur
  join catalog.building_identifiers i on i.building_id = cur.id and i.scheme = 'bin'
  where cur.status = 'standing'
    and exists (select 1 from raw.rows r where r.source = 'footprints' and r.removed_in_load is null
                and left(r.data ->> 'base_bbl', 1) = left(i.value, 1))
    and not exists (select 1 from raw.rows r where r.source = 'footprints' and r.key = i.value and r.removed_in_load is null)
  union all
  -- Status: the city has marked the footprint for demolition.
  select cur.id, 'status', 'footprints', to_jsonb(cur.status), o.value, 'The current footprint is marked for demolition'
  from cur join catalog.official_facts o on o.building_id = cur.id and o.field = 'footprint_status'
  where cur.status = 'standing' and o.value #>> '{}' = 'Marked for Demolition';

  -- New or still-present conflicts: insert, or refresh values. A dismissed or accepted conflict is reopened
  -- only if the official value changed since it was reviewed.
  insert into catalog.conflicts (building_id, field, source, curated_value, official_value, detail)
  select building_id, field, source, curated, official, detail from (
    select distinct on (building_id, field, source) * from c order by building_id, field, source
  ) x
  on conflict (building_id, field, source) do update
    set curated_value = excluded.curated_value,
        detail = excluded.detail,
        last_seen = now(),
        status = case
          when catalog.conflicts.status in ('dismissed', 'accepted') and catalog.conflicts.official_value is not distinct from excluded.official_value
            then catalog.conflicts.status
          else 'open' end,
        official_value = excluded.official_value;

  -- Open conflicts that no longer appear are resolved (the record or the source changed).
  update catalog.conflicts k set status = 'resolved', last_seen = now()
  where k.status = 'open'
    and not exists (select 1 from c where c.building_id = k.building_id and c.field = k.field and c.source = k.source);

  return query select (select count(*) from catalog.official_facts), (select count(*) from catalog.conflicts where status = 'open');
end $$;

-- create or replace resets the SECURITY DEFINER setting made in 0010, so set it again.
alter function catalog.build_official_facts() security definer set search_path = pg_catalog, catalog, raw, pg_temp;
revoke all on function catalog.build_official_facts() from public;
grant execute on function catalog.build_official_facts() to catalog_ingest;
revoke all on catalog.nrhp_candidates from public;
