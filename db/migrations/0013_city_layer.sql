-- 0013_city_layer.sql: the compact, typed "city layer" for the two giant datasets (footprints and PLUTO).
--
-- Why: raw.rows stores every row as a JSON cell. For the whole city (about 1.08 million footprints and 860 thousand
-- tax lots) that is about 1.4 GB with its change log, which does not fit Neon's free 1 GiB. The city layer keeps
-- only the fields the catalog uses, as real typed columns (about 100 bytes per row), and does not log the first
-- load row by row. The generic raw layer stays for the small sources (LPC, NRHP, Wikidata). The old raw.rows
-- partitions for `footprints` and `pluto` become legacy: nothing reads them any more, and they are NOT dropped here
-- (dropping them needs Jake's approval).
--
--   city.buildings  one row per building footprint (BIN). Building facts. Key = BIN as text, `#n` added for the
--                   few BINs the city gives to several footprints (same rule as scripts/ingest.mjs).
--   city.lots       one row per PLUTO tax lot (BBL). LOT facts: never merged into buildings. No owner columns, ever.
--   city.changes    change log for changed and removed rows, and for added rows only when the source already had
--                   live rows. The first full load logs nothing per row.
--   city.stage_*    unlogged staging tables the loader fills; city.apply_load() validates and applies them.
--
-- row_hash is the first 8 bytes of a SHA-256 of the row's values, computed by the loader. It is only compared
-- between the old and new version of the SAME row, so a collision means one changed row going unnoticed:
-- probability about 2^-64 (5e-20) per changed row. Not a security feature.

create schema city;
revoke all on schema city from public;

alter table raw.loads add column rows_expected integer;  -- the source's own row count; city.apply_load refuses a mismatch

create table city.building_statuses (
  code smallint generated always as identity primary key,
  label text not null unique
);

-- Columns are ordered by size (8-byte, 4-byte, 2-byte, text): Postgres pads each column to its own alignment, so
-- this order keeps rows small. The generated `borough` is the first digit of the BBL (1 Manhattan, 2 Bronx,
-- 3 Brooklyn, 4 Queens, 5 Staten Island).
create table city.buildings (
  lon double precision,                       -- centre of the footprint
  lat double precision,
  roof_height_ft double precision,
  base_bbl bigint,
  row_hash bigint not null,
  bin integer not null,
  first_load integer not null references raw.loads(id),
  last_changed_load integer not null references raw.loads(id),
  removed_in_load integer references raw.loads(id),
  construction_year smallint,                 -- a rounded estimate; 0 means unknown
  ground_elevation_ft smallint,
  status smallint references city.building_statuses(code),   -- Constructed, Demolition, ...
  borough smallint generated always as ((base_bbl / 1000000000)::smallint) stored,
  key text primary key,
  name text
);

create table city.lots (
  bbl bigint primary key,
  row_hash bigint not null,
  lot_area_sqft integer,
  building_area_sqft integer,
  residential_units integer,
  first_load integer not null references raw.loads(id),
  last_changed_load integer not null references raw.loads(id),
  removed_in_load integer references raw.loads(id),
  num_floors real,
  year_built smallint,                        -- 0 and 1900 are placeholders in PLUTO
  year_alter1 smallint,
  year_alter2 smallint,
  num_buildings smallint,
  land_use smallint,
  borough smallint generated always as ((bbl / 1000000000)::smallint) stored,
  building_class text,
  zoning_district1 text,
  historic_district text,
  landmark text,
  address text
);

create unlogged table city.stage_buildings (
  load_id integer not null,
  lon double precision, lat double precision, roof_height_ft double precision, base_bbl bigint,
  row_hash bigint not null, bin integer not null,
  construction_year smallint, ground_elevation_ft smallint, status smallint,
  key text not null, name text
);
create unlogged table city.stage_lots (
  load_id integer not null,
  bbl bigint not null, row_hash bigint not null,
  lot_area_sqft integer, building_area_sqft integer, residential_units integer,
  num_floors real, year_built smallint, year_alter1 smallint, year_alter2 smallint, num_buildings smallint, land_use smallint,
  building_class text, zoning_district1 text, historic_district text, landmark text, address text
);

create table city.changes (
  load_id integer not null references raw.loads(id),
  source text not null check (source in ('footprints', 'pluto')),
  key text not null,
  change text not null check (change in ('added', 'changed', 'removed')),
  old_hash bigint,
  new_hash bigint,
  old_values jsonb,       -- changed: only the columns that changed, with their OLD values; removed: the whole old row
  primary key (load_id, source, key)
);

-- Readable view of buildings (status as words).
create view city.v_buildings as
select b.key, b.bin, b.base_bbl, b.borough, b.lon, b.lat, b.roof_height_ft, b.ground_elevation_ft, b.construction_year,
       s.label as status, b.name, b.first_load, b.last_changed_load, b.removed_in_load
from city.buildings b left join city.building_statuses s on s.code = b.status;

-- The loader asks for the code of each status word it meets (new words are added).
create function city.status_code(p_label text) returns smallint language plpgsql as $$
declare c smallint;
begin
  select code into c from city.building_statuses where label = p_label;
  if c is null then
    insert into city.building_statuses (label) values (p_label) on conflict (label) do nothing;
    select code into c from city.building_statuses where label = p_label;
  end if;
  return c;
end $$;

-- Validates a staged load and applies it in one transaction, with the same safety rules as raw.apply_load:
-- refuses an empty load, a load under p_min_ratio of the live rows, a row count that differs from the source's own
-- count, repeated keys, and a load that is not running. Soft-removes rows missing from the load.
create function city.apply_load(p_load bigint, p_source text, p_min_ratio numeric default 0.9) returns raw.loads
language plpgsql as $$
declare
  l raw.loads%rowtype;
  v_tab text; v_stage text; v_key text;
  v_cols text; v_sets text; v_bookkeeping text[];
  staged bigint; distinct_keys bigint; live bigint;
  n_added bigint := 0; n_changed bigint := 0; n_removed bigint := 0; n_same bigint; only_load boolean;
begin
  if p_source = 'footprints' then v_tab := 'city.buildings'; v_stage := 'city.stage_buildings'; v_key := 'key';
  elsif p_source = 'pluto' then v_tab := 'city.lots'; v_stage := 'city.stage_lots'; v_key := 'bbl';
  else raise exception 'city.apply_load does not handle source %', p_source; end if;
  perform pg_advisory_xact_lock(hashtext('city.apply_load.' || p_source));

  select * into l from raw.loads where id = p_load for update;
  if not found then raise exception 'load % does not exist', p_load; end if;
  if l.source <> p_source then raise exception 'load % belongs to source %, not %', p_load, l.source, p_source; end if;
  if l.status <> 'running' then raise exception 'load % is already %', p_load, l.status; end if;

  execute format('select count(*), count(distinct %I) from %s where load_id = $1', v_key, v_stage) into staged, distinct_keys using p_load;
  execute format('select count(*) from %s where removed_in_load is null', v_tab) into live;
  if staged = 0 then raise exception 'load % staged no rows', p_load; end if;
  if staged <> distinct_keys then raise exception 'load % has repeated keys (% rows, % distinct)', p_load, staged, distinct_keys; end if;
  if live > 0 and staged < live * p_min_ratio then
    raise exception 'load % has % rows but % are live (minimum ratio %): refusing to apply', p_load, staged, live, p_min_ratio;
  end if;
  if l.rows_expected is not null and staged <> l.rows_expected then
    raise exception 'load % has % rows but the source reports %: refusing to apply', p_load, staged, l.rows_expected;
  end if;

  -- data columns = stage columns except load_id, the key and the hash
  select string_agg(quote_ident(attname), ', ' order by attnum),
         string_agg(format('%1$I = excluded.%1$I', attname), ', ' order by attnum)
    into v_cols, v_sets
  from pg_attribute where attrelid = v_stage::regclass and attnum > 0 and not attisdropped and attname not in ('load_id', 'row_hash', v_key);
  v_bookkeeping := array['row_hash', 'first_load', 'last_changed_load', 'removed_in_load', 'borough', v_key];

  -- Change log. Added rows are logged only when the source already had live rows (the first load logs nothing per row).
  if live > 0 then
    execute format($q$insert into city.changes (load_id, source, key, change, new_hash)
      select %1$L, %2$L, s.%3$I::text, 'added', s.row_hash
      from %4$s s left join %5$s t on t.%3$I = s.%3$I
      where s.load_id = %1$L and (t.%3$I is null or t.removed_in_load is not null)$q$, p_load, p_source, v_key, v_stage, v_tab);
    get diagnostics n_added = row_count;
    execute format($q$insert into city.changes (load_id, source, key, change, old_hash, new_hash, old_values)
      select %1$L, %2$L, t.%3$I::text, 'changed', t.row_hash, s.row_hash,
        (select jsonb_object_agg(o.key, o.value) from jsonb_each(to_jsonb(t) - %6$L::text[]) o
          where o.value is distinct from (to_jsonb(s) -> o.key))
      from %4$s s join %5$s t on t.%3$I = s.%3$I
      where s.load_id = %1$L and t.removed_in_load is null and t.row_hash <> s.row_hash$q$, p_load, p_source, v_key, v_stage, v_tab, v_bookkeeping);
    get diagnostics n_changed = row_count;
    execute format($q$insert into city.changes (load_id, source, key, change, old_hash, old_values)
      select %1$L, %2$L, t.%3$I::text, 'removed', t.row_hash, jsonb_strip_nulls(to_jsonb(t) - %6$L::text[])
      from %5$s t
      where t.removed_in_load is null
        and not exists (select 1 from %4$s s where s.load_id = %1$L and s.%3$I = t.%3$I)$q$, p_load, p_source, v_key, v_stage, v_tab, v_bookkeeping);
    get diagnostics n_removed = row_count;
  end if;

  execute format($q$insert into %1$s as t (%2$I, %3$s, row_hash, first_load, last_changed_load)
    select s.%2$I, %4$s, s.row_hash, %5$L, %5$L from %6$s s where s.load_id = %5$L
    on conflict (%2$I) do update set %7$s, row_hash = excluded.row_hash, last_changed_load = %5$L, removed_in_load = null
    where t.row_hash <> excluded.row_hash or t.removed_in_load is not null$q$,
    v_tab, v_key, v_cols, (select string_agg('s.' || x, ', ') from unnest(string_to_array(v_cols, ', ')) x), p_load, v_stage, v_sets);

  execute format($q$update %1$s t set removed_in_load = %2$L
    where t.removed_in_load is null and not exists (select 1 from %3$s s where s.load_id = %2$L and s.%4$I = t.%4$I)$q$, v_tab, p_load, v_stage, v_key);
  if live = 0 then n_added := staged; end if;

  n_same := staged - n_added - n_changed;
  -- truncate gives the space back at once when this load is the only one staged; otherwise delete just this load
  execute format('select not exists (select 1 from %s where load_id <> $1)', v_stage) into only_load using p_load;
  if only_load then execute format('truncate %s', v_stage); else execute format('delete from %s where load_id = $1', v_stage) using p_load; end if;

  update raw.loads set status = 'succeeded', finished_at = now(), rows_fetched = staged,
    rows_added = n_added, rows_changed = n_changed, rows_removed = n_removed, rows_unchanged = n_same
  where id = p_load returning * into l;
  return l;
end $$;

-- A failed or abandoned load: drop its staged rows and mark it failed (callable by the refresh login).
create function city.discard_load(p_load bigint, p_error text default null) returns void language plpgsql as $$
begin
  delete from city.stage_buildings where load_id = p_load;
  delete from city.stage_lots where load_id = p_load;
  update raw.loads set status = 'failed', finished_at = now(), error = left(p_error, 500) where id = p_load and status = 'running';
end $$;

-- Like raw.prune_changes: keep the fact that a row changed, drop the old contents beyond the newest p_keep_loads loads.
create function city.prune_changes(p_keep_loads integer default 12) returns bigint language plpgsql as $$
declare n bigint;
begin
  update city.changes c set old_values = null
  where old_values is not null
    and c.load_id <= (
      select coalesce(min(id), 0) from (
        select id, row_number() over (order by id desc) rn
        from raw.loads where status = 'succeeded' and source = c.source
      ) recent where rn = p_keep_loads);
  get diagnostics n = row_count;
  return n;
end $$;

alter function city.status_code(text) security definer set search_path = pg_catalog, city, pg_temp;
alter function city.apply_load(bigint, text, numeric) security definer set search_path = pg_catalog, city, raw, pg_temp;
alter function city.discard_load(bigint, text) security definer set search_path = pg_catalog, city, raw, pg_temp;
alter function city.prune_changes(integer) security definer set search_path = pg_catalog, city, raw, pg_temp;
revoke all on all tables in schema city from public;
revoke all on function city.status_code(text), city.apply_load(bigint, text, numeric), city.discard_load(bigint, text), city.prune_changes(integer) from public;

-- Roles. catalog_ingest (the monthly refresh login) reads city data, fills the stage tables and calls the functions;
-- it cannot write city tables directly. catalog_reader, catalog_agent and site_reader get nothing here.
grant usage on schema city to catalog_ingest;
grant select on all tables in schema city to catalog_ingest;
grant insert, delete on city.stage_buildings, city.stage_lots to catalog_ingest;
grant execute on function city.status_code(text), city.apply_load(bigint, text, numeric), city.discard_load(bigint, text),
  city.prune_changes(integer) to catalog_ingest;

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


-- create or replace resets the SECURITY DEFINER setting made in 0010 and 0012, so set it again (now with city).
alter function catalog.build_official_facts() security definer set search_path = pg_catalog, catalog, raw, city, pg_temp;
revoke all on function catalog.build_official_facts() from public;
grant execute on function catalog.build_official_facts() to catalog_ingest;
