-- 0019_lpc_designation_bbl.sql: match LPC designations on BIN and BBL; rename_building write function.
--
-- LPC designations can list the same BIN on several tax lots (for example bridge infrastructure). Joining on BIN
-- alone attached LP-00098 (Brooklyn Bridge, bridge lot 3000367504) to 60 Water Street (lot 3000360001, BIN 3398406).
-- When the designation row carries a BBL and the building has a known lot, they must agree or the row is skipped.
--
-- Before/after on Neon main (Dec 2026): 3,668 lpc_designation fact rows on 3,005 buildings with the old BIN-only
-- join; after the BBL check, 3,355 rows on 2,843 buildings (313 rows on 168 buildings dropped).
--
-- Facts now read footprints and PLUTO from the city layer (same fields, values, scopes and rules as 0012).
create or replace function catalog.build_official_facts() returns table (facts bigint, open_conflicts bigint)
language plpgsql as $$
begin
  create temporary table f on commit drop as
  with bins as (
    select i.building_id, i.value as bin from catalog.building_identifiers i where i.scheme = 'bin'
  ),
  fp as (
    select b.building_id, c.key, c.lon, c.lat, c.roof_height_ft, c.construction_year, c.base_bbl, s.label as status, c.last_changed_load::bigint as load_id
    from bins b join city.buildings c on c.key = b.bin and c.removed_in_load is null
    left join city.building_statuses s on s.code = c.status
  ),
  lot as (
    select fp.building_id, p.bbl::text as key, p.year_built, p.num_floors, p.num_buildings, p.land_use, p.building_class, p.zoning_district1,
           p.lot_area_sqft, p.building_area_sqft, p.residential_units, p.historic_district, p.landmark, p.last_changed_load::bigint as load_id
    from fp join city.lots p on p.bbl = fp.base_bbl and p.removed_in_load is null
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
  building_lot as (
    select b.building_id,
      coalesce(fp.base_bbl::text,
        (select i.value from catalog.building_identifiers i where i.building_id = b.building_id and i.scheme = 'bbl' limit 1)) as bbl
    from bins b
    left join fp on fp.building_id = b.building_id
  ),
  des as (
    select b.building_id, r.key, r.data, r.last_changed_load as load_id,
      case
        when coalesce(nullif(r.data ->> 'bbl', ''), '') ~ '^[1-5][0-9]{9}$'
         and bl.bbl is not null and r.data ->> 'bbl' = bl.bbl then 'bin and BBL'
        else 'bin'
      end as join_basis
    from bins b
    join raw.rows r on r.source = 'lpc_designations' and r.data ->> 'bin_number' = b.bin
      and r.removed_in_load is null and r.data ->> 'most_curre' = '1'
    left join building_lot bl on bl.building_id = b.building_id
    where not (
      coalesce(nullif(r.data ->> 'bbl', ''), '') ~ '^[1-5][0-9]{9}$'
      and bl.bbl is not null
      and r.data ->> 'bbl' <> bl.bbl
    )
  ),
  site as (
    select distinct on (d.building_id, s.key) d.building_id, s.key, s.data, s.last_changed_load as load_id
    from des d join raw.rows s on s.source = 'lpc_landmark_sites' and s.data ->> 'lpc_lpnumb' = d.data ->> 'lp_number'
      and s.removed_in_load is null
  ),
  facts as (
    -- footprints: building facts (from city.buildings)
    select building_id, 'point' field, jsonb_build_object('lon', lon::numeric, 'lat', lat::numeric) v,
           'building' scope, false approx, 'footprints' src, key, load_id, 'bin' basis
      from fp where lon is not null and lat is not null
    union all select building_id, 'roof_height_ft', to_jsonb(roof_height_ft::numeric), 'building', false, 'footprints', key, load_id, 'bin'
      from fp where roof_height_ft > 0
    union all select building_id, 'construction_year', to_jsonb(construction_year::integer), 'building', true, 'footprints', key, load_id, 'bin'
      from fp where construction_year > 0
    union all select building_id, 'footprint_status', to_jsonb(status), 'building', false, 'footprints', key, load_id, 'bin'
      from fp where status is not null
    union all select building_id, 'bbl', to_jsonb(base_bbl::text), 'building', false, 'footprints', key, load_id, 'bin'
      from fp where base_bbl is not null
    -- PLUTO: lot facts (from city.lots)
    union all select building_id, 'year_built', to_jsonb(year_built::integer), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where year_built not in (0, 1900)
    union all select building_id, 'floors', to_jsonb(num_floors::numeric), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where num_floors > 0
    union all select building_id, 'buildings_on_lot', to_jsonb(num_buildings::integer), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where num_buildings is not null
    union all select building_id, 'land_use', to_jsonb(land_use::text), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where land_use is not null
    union all select building_id, 'building_class', to_jsonb(building_class), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where building_class is not null
    union all select building_id, 'zoning', to_jsonb(zoning_district1), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where zoning_district1 is not null
    union all select building_id, 'lot_area_sqft', to_jsonb(lot_area_sqft::numeric), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where lot_area_sqft > 0
    union all select building_id, 'building_area_sqft', to_jsonb(building_area_sqft::numeric), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where building_area_sqft > 0
    union all select building_id, 'residential_units', to_jsonb(residential_units::integer), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where residential_units > 0
    union all select building_id, 'historic_district', to_jsonb(historic_district), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where historic_district is not null
    union all select building_id, 'landmark', to_jsonb(landmark), 'lot', false, 'pluto', key, load_id, 'bbl via footprint'
      from lot where landmark is not null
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
    -- LPC designations: current rows for this BIN when the designation lot (BBL), if present, matches the
    -- building's tax lot (footprint BBL or a stored bbl identifier). BIN-only rows on another lot are skipped.
    union all select building_id, 'lpc_designation', jsonb_strip_nulls(jsonb_build_object(
             'lp_number', data ->> 'lp_number', 'name', data ->> 'lm_name', 'type', data ->> 'lm_type',
             'status', data ->> 'status', 'designated', left(data ->> 'desdate', 10))),
           'building', false, 'lpc_designations', key, load_id, join_basis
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
    and exists (select 1 from city.buildings r where r.removed_in_load is null and r.borough::text = left(i.value, 1))
    and not exists (select 1 from city.buildings r where r.key = i.value and r.removed_in_load is null)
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


create or replace function catalog.rename_building(p_building_id text, p_new_name text, p_source_id text, p_locator text,
                                      p_actor text, p_reason text default null) returns jsonb
language plpgsql set search_path = catalog, public as $$
declare
  prof jsonb; old_name text; newprof jsonb; ev jsonb;
begin
  if coalesce(p_building_id, '') = '' then raise exception 'building_id required'; end if;
  if coalesce(p_new_name, '') = '' then raise exception 'new_name required'; end if;
  if coalesce(p_source_id, '') = '' then raise exception 'source_id required'; end if;
  if coalesce(p_actor, '') = '' then raise exception 'actor required'; end if;
  if not exists (select 1 from sources where source_id = p_source_id) then
    raise exception 'unknown source %', p_source_id;
  end if;

  select profile into prof from buildings where id = p_building_id for update;
  if prof is null then raise exception 'building % not found', p_building_id; end if;

  old_name := prof ->> 'canonical_name';
  if old_name is not distinct from p_new_name then
    return jsonb_build_object('building_id', p_building_id, 'unchanged', true, 'name', p_new_name);
  end if;

  newprof := jsonb_set(prof, '{canonical_name}', to_jsonb(p_new_name));
  ev := jsonb_build_object('source_id', p_source_id, 'locator', p_locator, 'url', null, 'source_date', null,
                           'accessed_on', to_char(current_date, 'YYYY-MM-DD'), 'paths', jsonb_build_array('/canonical_name'));
  newprof := jsonb_set(newprof, '{evidence}', jarr(newprof -> 'evidence') || ev);
  perform validate_profile(newprof);

  update buildings set profile = newprof where id = p_building_id;
  perform refresh_buildings(array[p_building_id]);

  insert into change_log (table_name, row_id, op, field, old_value, new_value, actor)
  values ('buildings', p_building_id, 'update', '/canonical_name', to_jsonb(old_name),
          jsonb_build_object('name', p_new_name, 'reason', coalesce(p_reason, '')), p_actor);

  return jsonb_build_object('building_id', p_building_id, 'old', old_name, 'new', p_new_name);
end
$$;

revoke all on function catalog.rename_building(text, text, text, text, text, text) from public;

-- create or replace resets the SECURITY DEFINER setting made in 0010 and 0012, so set it again (now with city).
alter function catalog.build_official_facts() security definer set search_path = pg_catalog, catalog, raw, city, pg_temp;
revoke all on function catalog.build_official_facts() from public;
grant execute on function catalog.build_official_facts() to catalog_ingest;
