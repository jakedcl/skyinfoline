-- 0009_official_facts.sql: attach official facts from the raw layer to buildings (Phase 4, step 4).
--
-- catalog.official_facts holds, for each researched building, the facts that public datasets give for it:
-- one row per fact, with its source row, the load it came from, the retrieval date, how the building was
-- matched (join_basis) and whether the fact describes the building or the tax lot (scope). It is DERIVED
-- from raw.* and catalog.building_identifiers by catalog.build_official_facts(); never edited by hand.
--
-- catalog.conflicts lists where an official fact disagrees with the researched record. Nothing is
-- overwritten: a person reviews each conflict and marks it accepted (the record should change, through the
-- write functions) or dismissed (the record is right). Review decisions survive rebuilds.
--
-- Matching rules (approve once, then they run unattended):
--   * Footprints: the building's BIN equals the footprint BIN. Building-level facts.
--   * PLUTO: the matched footprint's base BBL equals the PLUTO lot. Lot-level facts. Facts that only make
--     sense for one building (year built, floors) are compared only when the lot holds exactly one building.
--   * LPC building database: the building's BIN equals the LPC row's BIN, and that BIN has exactly one LPC
--     row. A BIN with several LPC rows (a house and its garage, for example) is skipped, not guessed.
--   * Placeholders are not facts: PLUTO year built 0 or 1900, LPC "0" and "Not determined", footprint
--     construction year 0. Footprint construction years are rounded estimates and are stored as approximate.

create table catalog.official_facts (
  building_id text not null references catalog.buildings(id) on delete cascade,
  field text not null,
  value jsonb not null,
  scope text not null check (scope in ('building', 'lot')),
  approximate boolean not null default false,
  source text not null,
  source_key text not null,
  load_id bigint not null references raw.loads(id),
  retrieved_at timestamptz not null,
  join_basis text not null,
  primary key (building_id, field, source, source_key)
);
create index on catalog.official_facts (field);

create table catalog.conflicts (
  id bigint generated always as identity primary key,
  building_id text not null references catalog.buildings(id) on delete cascade,
  field text not null,
  source text not null,
  curated_value jsonb,
  official_value jsonb,
  detail text,
  status text not null default 'open' check (status in ('open', 'accepted', 'dismissed', 'resolved')),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  reviewed_by text,
  reviewed_at timestamptz,
  note text,
  unique (building_id, field, source)
);
create index on catalog.conflicts (status);

-- Placeholder-aware readers.
create function catalog.lpc_text(v text) returns text language sql immutable as $$
  select case when v is null or btrim(v) in ('', '0', 'Not determined', 'Not Determined') then null else btrim(v) end
$$;
create function catalog.as_int(v text) returns integer language sql immutable as $$
  select case when v ~ '^\s*-?\d+(\.0+)?\s*$' then trunc(v::numeric)::integer end
$$;
create function catalog.as_num(v text) returns numeric language sql immutable as $$
  select case when v ~ '^\s*-?\d+(\.\d+)?\s*$' then v::numeric end
$$;

create function catalog.build_official_facts() returns table (facts bigint, open_conflicts bigint)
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

-- Reviewing a conflict (owner only). accept = the record should change (then apply it through apply_claim);
-- dismiss = the researched value is right.
create function catalog.review_conflict(p_id bigint, p_decision text, p_reviewer text, p_note text default null)
returns catalog.conflicts language plpgsql as $$
declare r catalog.conflicts;
begin
  if p_decision not in ('accepted', 'dismissed') then raise exception 'decision must be accepted or dismissed'; end if;
  update catalog.conflicts set status = p_decision, reviewed_by = p_reviewer, reviewed_at = now(), note = p_note
  where id = p_id returning * into r;
  if not found then raise exception 'conflict % not found', p_id; end if;
  return r;
end $$;

revoke all on function catalog.build_official_facts(), catalog.review_conflict(bigint, text, text, text) from public;
grant select on catalog.official_facts, catalog.conflicts to catalog_reader;
-- The site's read-only login needs official facts later, but not the review queue.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'site_reader') then
    execute 'revoke all on catalog.conflicts from site_reader';
  end if;
end $$;
