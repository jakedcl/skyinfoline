-- 0015_promote_buildings.sql: add buildings from public data to the catalog, by rule, additively.
--
-- WHAT IT DOES. A building in the city layer (city.buildings, one row per footprint) is promoted to a
-- catalog building if ANY of these rules holds (the thresholds are parameters):
--   landmark  an individual NYC landmark: raw.rows source lpc_designations, lm_type 'Individual Landmark',
--             status 'DESIGNATED', with a real BIN.
--   wikidata  a Wikidata item (source wikidata_nyc) lists the building's BIN.
--   tall      roof height >= p_tall_ft (default 200), or >= p_mid_ft (default 100) and built between
--             p_mid_from (1600) and p_mid_to (1944).
--   nrhp      (optional, off by default) a National Register building/structure listing whose address equals the
--             address of the building's tax lot, when the lot has exactly one footprint and the listing matches
--             exactly one building, within 300 m.
-- Historic-district membership alone never qualifies a building.
--
-- WHAT IT NEVER DOES. It only INSERTS: new buildings (with their derived rows), two registry sources if
-- missing, a batch record and change_log rows. It never updates, overwrites or deletes an existing building,
-- photo, claim or identifier. A building whose BIN is already in the catalog is skipped. Running it again adds
-- nothing (the BIN is the key; promoted_buildings.bin is also unique). A building with neither a name nor a tax-lot
-- address is held back (counted as unlabeled_held) unless p_allow_unlabeled is true. Footprints that share a BIN with
-- another footprint (BIN keys with a #n suffix) are not promoted: one BIN, one building, at most.
-- A building at the same address (or within 15 m) as an existing standing/unknown catalog building that has no
-- BIN is held back as a possible duplicate and is only counted, never merged and never promoted.
--
-- MARKER AND ROLLBACK. Every new building is in catalog.promoted_buildings with its batch id, and its record
-- carries research.flags = ['promoted_public_data']. catalog.rollback_promotion(batch) removes exactly the
-- buildings of one batch (it refuses if one of them has since gained photos, claims, holds or other changes).
--
-- Owner only (no grants). Test on the Neon `staging` branch first.

create table catalog.promotion_batches (
  batch       text primary key,
  created_at  timestamptz not null default now(),
  created_by  text not null,
  params      jsonb not null,
  note        text
);

create table catalog.promoted_buildings (
  building_id text primary key references catalog.buildings(id) on delete cascade,
  batch       text not null references catalog.promotion_batches(batch),
  bin         text not null unique,
  rules       text[] not null,
  promoted_at timestamptz not null default now()
);
create index promoted_buildings_batch_idx on catalog.promoted_buildings (batch);

revoke all on catalog.promotion_batches, catalog.promoted_buildings from public;

-- "35 WEST 65 STREET" -> "35 West 65th Street" (the same idea as displayAddress in the site).
create function catalog.promote_title(t text) returns text language sql immutable as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    initcap(lower(btrim(t))),
    '(\y(?:\d[0-9A-Za-z-]*|East|West|North|South)\s+\d*1[123])(\s+(?:Street|Avenue|Ave|Road|Place|Drive|Terrace)\y)', '\1th\2', 'g'),
    '(\y(?:\d[0-9A-Za-z-]*|East|West|North|South)\s+\d*)1(\s+(?:Street|Avenue|Ave|Road|Place|Drive|Terrace)\y)', '\11st\2', 'g'),
    '(\y(?:\d[0-9A-Za-z-]*|East|West|North|South)\s+\d*)2(\s+(?:Street|Avenue|Ave|Road|Place|Drive|Terrace)\y)', '\12nd\2', 'g'),
    '(\y(?:\d[0-9A-Za-z-]*|East|West|North|South)\s+\d*)3(\s+(?:Street|Avenue|Ave|Road|Place|Drive|Terrace)\y)', '\13rd\2', 'g'),
    '(\y(?:\d[0-9A-Za-z-]*|East|West|North|South)\s+\d+)(\s+(?:Street|Avenue|Ave|Road|Place|Drive|Terrace)\y)', '\1th\2', 'g')
$$;

-- Every qualifying building, with the rules that qualify it and whether it is already in the catalog.
-- Read-only. `qualifies` = at least one enabled rule holds (the nrhp rule only when p_use_nrhp).
create function catalog.promotion_candidates(
  p_tall_ft  numeric default 200,
  p_mid_ft   numeric default 100,
  p_mid_from integer default 1600,
  p_mid_to   integer default 1944,
  p_use_nrhp boolean default false)
returns table (
  bin text, bbl text, borough_name text, lon double precision, lat double precision, roof_ft numeric,
  built_year integer, fp_status text, lm_name text, lm_lps text[], lm_desdate text, lm_siblings integer,
  qid text, wd_label text, wd_year text, wd_bins integer, nrhp_ref text, nrhp_name text, address text,
  r_landmark boolean, r_wikidata boolean, r_tall boolean, r_nrhp boolean,
  qualifies boolean, in_catalog boolean, possible_dup boolean, labeled boolean)
language plpgsql set search_path = catalog, city, raw, public as $$
#variable_conflict use_column
begin
  -- Staged through small temporary tables (with statistics) so the planner never has to guess about the big ones.
  drop table if exists pc_n, pc_nl, pc_lotn, pc_nr, pc_fp, pc_q, pc_ex;

  -- National Register listings (buildings and structures) matched to a building by the address of its tax lot.
  create temporary table pc_n on commit drop as
    select r.data ->> 'ref_number' as ref, r.data ->> 'name' as name, r.data ->> 'borough' as borough,
           catalog.norm_addr(r.data ->> 'address') as addr, substring(r.data ->> 'address' from '^\d+') as hn,
           (r.data ->> 'lon')::double precision as lon, (r.data ->> 'lat')::double precision as lat
      from raw.rows r
     where r.source = 'nrhp_nyc' and r.removed_in_load is null and r.data ->> 'status' = 'Listed'
       and r.data ->> 'category' in ('building', 'structure') and (r.data ->> 'address') ~ '^\d';
  analyze pc_n;
  create temporary table pc_nl on commit drop as
    select l.bbl, l.address, case l.borough when 1 then 'Manhattan' when 2 then 'Bronx' when 3 then 'Brooklyn' when 4 then 'Queens' when 5 then 'Staten Island' end as borough,
           substring(l.address from '^\d+') as hn
      from city.lots l
     where l.removed_in_load is null and l.address ~ '^\d' and substring(l.address from '^\d+') in (select hn from pc_n);
  analyze pc_nl;
  create temporary table pc_lotn on commit drop as
    select b.base_bbl, count(*) as n from city.buildings b where b.removed_in_load is null group by 1 having count(*) = 1;
  analyze pc_lotn;
  create temporary table pc_nr on commit drop as
    with pairs as (
      select n.ref, n.name, f.bin::text as bin
        from pc_n n
        join pc_nl l on l.hn = n.hn and l.borough = n.borough
        join pc_lotn on pc_lotn.base_bbl = l.bbl
        join city.buildings f on f.base_bbl = l.bbl and f.removed_in_load is null and f.key = f.bin::text
       where catalog.norm_addr(l.address) = n.addr and f.lon is not null
         and st_dwithin(st_setsrid(st_makepoint(f.lon, f.lat), 4326)::geography, st_setsrid(st_makepoint(n.lon, n.lat), 4326)::geography, 300))
    select distinct on (p.bin) p.bin, p.ref, p.name from pairs p
     where (select count(*) from pairs q where q.ref = p.ref) = 1 order by p.bin, p.ref;
  analyze pc_nr;

  -- Footprints that match at least one rule.
  create temporary table pc_fp on commit drop as
  with fp as (
    select b.bin::text as bin, b.base_bbl::text as bbl, b.base_bbl, b.borough, b.lon, b.lat,
           nullif(b.roof_height_ft, 0)::numeric as roof_ft, nullif(b.construction_year, 0)::integer as cy, s.label as fp_status
      from city.buildings b left join city.building_statuses s on s.code = b.status
     where b.removed_in_load is null and b.key = b.bin::text and b.bin > 0 and b.lon is not null and b.lat is not null
  ),
  lm_rows as (
    select r.data ->> 'bin_number' as bin, r.data ->> 'lp_number' as lp, r.data ->> 'lm_name' as name,
           left(r.data ->> 'desdate', 10) as desdate
      from raw.rows r
     where r.source = 'lpc_designations' and r.removed_in_load is null
       and r.data ->> 'lm_type' = 'Individual Landmark' and r.data ->> 'status' = 'DESIGNATED'
       and r.data ->> 'bin_number' ~ '^[1-5][0-9]{6}$'
  ),
  lm_sib as (select lp, count(distinct bin)::integer as siblings from lm_rows group by lp),
  lm as (
    select l.bin, array_agg(distinct l.lp order by l.lp) as lps, (array_agg(l.name order by l.lp))[1] as name,
           (array_agg(l.desdate order by l.lp))[1] as desdate, max(s.siblings) as siblings
      from lm_rows l join lm_sib s using (lp) group by l.bin
  ),
  wd as (
    select distinct on (x.bin) x.bin, x.qid, x.label, x.yr, x.nbins
      from (
        select e.bin, r.data ->> 'qid' as qid, nullif(r.data ->> 'label', '') as label,
               case when r.data #>> '{inception,precision}' in ('year', 'month', 'day')
                     and (r.data #>> '{inception,date}') ~ '^[0-9]{4}' then substring(r.data #>> '{inception,date}' from '^[0-9]{4}') end as yr,
               jsonb_array_length(r.data -> 'bin') as nbins, coalesce((r.data ->> 'sitelinks')::integer, 0) as sitelinks
          from raw.rows r, lateral jsonb_array_elements_text(r.data -> 'bin') as e(bin)
         where r.source = 'wikidata_nyc' and r.removed_in_load is null and jsonb_typeof(r.data -> 'bin') = 'array'
           and e.bin ~ '^[1-5][0-9]{6}$'
      ) x order by x.bin, x.sitelinks desc, x.qid
  )
  select f.bin, f.bbl, f.base_bbl, f.borough, f.lon, f.lat, f.roof_ft, f.cy, f.fp_status,
         lm.name as lm_name, lm.lps as lm_lps, lm.desdate as lm_desdate, lm.siblings as lm_siblings,
         wd.qid, wd.label as wd_label, wd.yr as wd_year, wd.nbins as wd_bins, nr.ref as nrhp_ref, nr.name as nrhp_name,
         (lm.bin is not null) as r_landmark, (wd.bin is not null) as r_wikidata,
         coalesce(f.roof_ft >= p_tall_ft or (f.roof_ft >= p_mid_ft and f.cy between p_mid_from and p_mid_to), false) as r_tall,
         (nr.bin is not null) as r_nrhp
    from fp f left join lm on lm.bin = f.bin left join wd on wd.bin = f.bin left join pc_nr nr on nr.bin = f.bin
   where lm.bin is not null or wd.bin is not null or nr.bin is not null
      or coalesce(f.roof_ft >= p_tall_ft or (f.roof_ft >= p_mid_ft and f.cy between p_mid_from and p_mid_to), false);
  analyze pc_fp;

  create temporary table pc_q on commit drop as
    select q.*, case q.borough when 1 then 'Manhattan' when 2 then 'Bronx' when 3 then 'Brooklyn' when 4 then 'Queens' when 5 then 'Staten Island' end as borough_name,
           l.address, catalog.norm_addr(l.address) as naddr
      from pc_fp q left join city.lots l on l.bbl = q.base_bbl and l.removed_in_load is null;
  analyze pc_q;
  -- Existing catalog buildings with no BIN that are still standing or unknown: a promoted building at the same address
  -- (or within 15 m) is held back as a possible duplicate.
  create temporary table pc_ex on commit drop as
    select e.id, e.borough, st_x(e.point) as lon, st_y(e.point) as lat, e.point, a.na
      from catalog.buildings e
      left join lateral (select catalog.norm_addr(x.text) as na from catalog.building_addresses x where x.building_id = e.id) a on true
     where e.entity_kind = 'building' and coalesce(e.status, 'unknown') in ('standing', 'unknown', 'under_construction')
       and not exists (select 1 from catalog.building_identifiers i where i.building_id = e.id and i.scheme = 'bin');
  analyze pc_ex;

  return query
  select qn.bin, qn.bbl, qn.borough_name, qn.lon, qn.lat, qn.roof_ft, qn.cy, qn.fp_status, qn.lm_name, qn.lm_lps, qn.lm_desdate,
         qn.lm_siblings, qn.qid, qn.wd_label, qn.wd_year, qn.wd_bins, qn.nrhp_ref, qn.nrhp_name, qn.address,
         qn.r_landmark, qn.r_wikidata, qn.r_tall, qn.r_nrhp,
         (qn.r_landmark or qn.r_wikidata or qn.r_tall or (p_use_nrhp and qn.r_nrhp)) as qualifies,
         exists (select 1 from catalog.building_identifiers i where i.scheme = 'bin' and i.value = qn.bin) as in_catalog,
         exists (select 1 from pc_ex ex where ex.borough = qn.borough_name
                   and ((qn.naddr is not null and qn.naddr <> '' and ex.na = qn.naddr)
                        or (ex.point is not null and abs(ex.lon - qn.lon) < 0.0004 and abs(ex.lat - qn.lat) < 0.0003
                            and st_dwithin(ex.point::geography, st_setsrid(st_makepoint(qn.lon, qn.lat), 4326)::geography, 15)))) as possible_dup,
         -- has something to call it by: an LPC or Wikidata name, or a tax-lot address
         (nullif(btrim(qn.lm_name), '') is not null or (qn.wd_label is not null and qn.wd_label !~ '^Q[0-9]+$')
          or (qn.address is not null and btrim(qn.address) <> '')) as labeled
    from pc_q qn;
end
$$;

-- Promote (or, with p_dry_run, only count). Returns a JSON summary.
--   p_limit   at most this many new buildings per call (the script loops until none are left; keeps each call short)
--   p_batch   the batch id that marks these buildings
create function catalog.promote_buildings(
  p_batch    text,
  p_dry_run  boolean default true,
  p_tall_ft  numeric default 200,
  p_mid_ft   numeric default 100,
  p_mid_from integer default 1600,
  p_mid_to   integer default 1944,
  p_use_nrhp boolean default false,
  p_limit    integer default 500,
  p_actor    text default 'promote',
  p_allow_unlabeled boolean default false)
returns jsonb language plpgsql set search_path = catalog, public as $$
declare
  v_params jsonb := jsonb_build_object('tall_ft', p_tall_ft, 'mid_ft', p_mid_ft, 'mid_year_from', p_mid_from,
                                       'mid_year_to', p_mid_to, 'use_nrhp', p_use_nrhp);
  v_asof text; v_srcdate text; v_n integer; v_bad integer; v_stats jsonb;
begin
  if coalesce(p_batch, '') !~ '^[a-z0-9][a-z0-9._-]{2,60}$' then raise exception 'batch id must be 3-61 characters of a-z 0-9 . _ -'; end if;
  if p_limit < 1 or p_limit > 2000 then raise exception 'p_limit must be between 1 and 2000'; end if;

  drop table if exists promo_all;
  create temporary table promo_all on commit drop as
    select * from catalog.promotion_candidates(p_tall_ft, p_mid_ft, p_mid_from, p_mid_to, p_use_nrhp);

  select jsonb_build_object(
    'params', v_params,
    'footprints_matching_any_rule', count(*) filter (where r_landmark or r_wikidata or r_tall or r_nrhp),
    'qualifying', count(*) filter (where qualifies),
    'already_in_catalog', count(*) filter (where qualifies and in_catalog),
    'possible_duplicates_held', count(*) filter (where qualifies and not in_catalog and possible_dup),
    'unlabeled_held', count(*) filter (where qualifies and not in_catalog and not possible_dup and not labeled and not p_allow_unlabeled),
    'new', count(*) filter (where qualifies and not in_catalog and not possible_dup and (labeled or p_allow_unlabeled)),
    'by_rule', jsonb_build_object(
      'landmark', jsonb_build_object('qualifying', count(*) filter (where r_landmark), 'new', count(*) filter (where r_landmark and not in_catalog and not possible_dup and (labeled or p_allow_unlabeled))),
      'wikidata', jsonb_build_object('qualifying', count(*) filter (where r_wikidata), 'new', count(*) filter (where r_wikidata and not in_catalog and not possible_dup and (labeled or p_allow_unlabeled))),
      'tall',     jsonb_build_object('qualifying', count(*) filter (where r_tall),     'new', count(*) filter (where r_tall and not in_catalog and not possible_dup and (labeled or p_allow_unlabeled))),
      'nrhp',     jsonb_build_object('qualifying', count(*) filter (where r_nrhp),     'new', count(*) filter (where r_nrhp and not in_catalog and not possible_dup and (labeled or p_allow_unlabeled)), 'enabled', p_use_nrhp)),
    'new_with_name',   count(*) filter (where qualifies and not in_catalog and not possible_dup and (labeled or p_allow_unlabeled) and (lm_name is not null or wd_label is not null)),
    'new_with_year',   count(*) filter (where qualifies and not in_catalog and not possible_dup and (labeled or p_allow_unlabeled) and (built_year is not null or wd_year is not null)),
    'new_with_height', count(*) filter (where qualifies and not in_catalog and not possible_dup and (labeled or p_allow_unlabeled) and roof_ft is not null),
    'new_with_address',count(*) filter (where qualifies and not in_catalog and not possible_dup and (labeled or p_allow_unlabeled) and address is not null),
    -- sparse: lacks at least two of (a landmark/Wikidata name, a year, a roof height); bare: lacks all three
    'new_sparse', count(*) filter (where qualifies and not in_catalog and not possible_dup and (labeled or p_allow_unlabeled)
                    and ((lm_name is null and wd_label is null)::int + (built_year is null and wd_year is null)::int + (roof_ft is null)::int) >= 2),
    'new_bare', count(*) filter (where qualifies and not in_catalog and not possible_dup and (labeled or p_allow_unlabeled)
                    and lm_name is null and wd_label is null and built_year is null and wd_year is null and roof_ft is null))
    into v_stats from promo_all;

  if p_dry_run then return v_stats || jsonb_build_object('dry_run', true, 'inserted', 0); end if;

  if (v_stats ->> 'new')::integer = 0 then  -- nothing to add: do not create an empty batch
    return v_stats || jsonb_build_object('dry_run', false, 'inserted', 0, 'remaining', 0);
  end if;

  -- One writer at a time.
  perform pg_advisory_xact_lock(hashtext('catalog.promote_buildings'));

  insert into sources (source_id, title, owner, url, reuse) values
    ('WIKIDATA', 'Wikidata', 'Wikimedia Foundation', 'https://www.wikidata.org/', 'CC0 public domain dedication; link the item'),
    ('NPS-NRHP', 'National Register of Historic Places locations', 'National Park Service',
     'https://mapservices.nps.gov/arcgis/rest/services/cultural_resources/nrhp_locations/MapServer/0', 'US Government work; public domain')
  on conflict (source_id) do nothing;
  insert into promotion_batches (batch, created_by, params) values (p_batch, p_actor, v_params) on conflict (batch) do nothing;

  select (retrieved_at at time zone 'UTC')::date::text, (source_updated_at at time zone 'UTC')::date::text into v_asof, v_srcdate
    from raw.loads where source = 'footprints' and status = 'succeeded' order by finished_at desc limit 1;
  v_asof := coalesce(v_asof, to_char(current_date, 'YYYY-MM-DD'));

  drop table if exists promo_chunk;
  create temporary table promo_chunk on commit drop as
  with c as (
    select a.*, 'nyc-' || gen_random_uuid() as nid,
           coalesce(nullif(btrim(a.lm_name), ''),
                    case when a.wd_label is not null and a.wd_label !~ '^Q[0-9]+$' then
                      case when a.wd_bins > 1 and a.address is not null then a.wd_label || ' (' || promote_title(a.address) || ')' else a.wd_label end end,
                    case when a.address is not null and btrim(a.address) <> '' then promote_title(a.address) end,
                    'Unnamed building, ' || a.borough_name) as nm,
           (nullif(btrim(a.lm_name), '') is not null) as nm_lpc,
           (nullif(btrim(a.lm_name), '') is null and a.wd_label is not null and a.wd_label !~ '^Q[0-9]+$') as nm_wd,
           case when a.built_year is not null then a.built_year::text when a.wd_year is not null then a.wd_year end as yr,
           (a.built_year is not null) as yr_fp,
           (a.lm_desdate ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$') as lm_date_ok
      from promo_all a
     where a.qualifies and not a.in_catalog and not a.possible_dup and (a.labeled or p_allow_unlabeled)
     order by a.bin limit p_limit
  )
  select c.bin, c.nid, c.nm,
    array_remove(array[case when c.r_landmark then 'landmark' end, case when c.r_wikidata then 'wikidata' end,
                       case when c.r_tall then 'tall' end, case when c.r_nrhp and p_use_nrhp then 'nrhp' end], null) as rules,
    jsonb_build_object(
      'id', c.nid, 'canonical_name', c.nm, 'aliases', null, 'borough', c.borough_name, 'neighborhood', null,
      'addresses', case when c.address is not null and btrim(c.address) <> '' then
          jsonb_build_array(jsonb_build_object('text', c.address, 'kind', 'tax_lot', 'valid_from', null, 'valid_to', null)) end,
      'status', jsonb_build_object(
          'value', case when c.fp_status = 'Marked for Construction' then 'under_construction'
                        when c.fp_status in ('Constructed', 'Alteration', 'Correction', 'Geometry', 'Marked for Demolition') then 'standing'
                        else 'unknown' end,
          'as_of', jsonb_build_object('start', v_asof, 'end', v_asof, 'precision', 'day', 'approximate', false),
          'basis', 'Mapped in the NYC building footprints layer (footprint status: ' || coalesce(c.fp_status, 'not given')
                   || '), matched by BIN. Not checked in the field.'),
      'dates', jsonb_build_object('start', null, 'opening', null, 'proposal', null, 'completion', null, 'demolition', null, 'destruction', null,
          'construction', case when c.yr is not null then jsonb_build_object('start', c.yr, 'end', c.yr, 'precision', 'year',
                                'approximate', c.yr_fp) end),
      'era', null,
      'spatial', jsonb_build_object('geometry', null, 'point', jsonb_build_object(
          'crs', 'OGC:CRS84', 'lat', round(c.lat::numeric, 8), 'lon', round(c.lon::numeric, 8), 'as_of', v_asof,
          'method', 'point_on_oti_footprint', 'accuracy_m', null)),
      'measurements', case when c.roof_ft is not null then jsonb_build_object('floor_counts', null, 'heights', jsonb_build_array(
          jsonb_build_object('type', 'roof', 'unit', 'ft', 'value', round(c.roof_ft, 2), 'condition', 'observed',
                             'reference', 'lowest_building_ground', 'uncertainty', null, 'vertical_datum', null))) end,
      'architecture', jsonb_build_object('styles', null, 'materials', null, 'building_type', null, 'design_features', null,
                                         'structural_systems', null, 'engineering_features', null),
      'use', jsonb_build_object('as_of', null, 'current', null, 'original', null),
      'people', null,
      'chronology', case when c.r_landmark and c.lm_date_ok then jsonb_build_array(jsonb_build_object(
          'type', 'designation', 'date', jsonb_build_object('start', c.lm_desdate, 'end', c.lm_desdate, 'precision', 'day', 'approximate', false),
          'description', 'NYC LPC individual designation ' || array_to_string(c.lm_lps, ', ') || '.')) end,
      'records_and_firsts', null, 'cultural_history', null, 'fun_facts', null, 'visual_identifiers', null, 'viewing', null, 'relationships', null,
      'significance', jsonb_build_object(
          'tier', case when c.r_landmark then 'significant' else 'locally_significant' end,
          'tags', to_jsonb(array_remove(array[case when c.r_landmark then 'individual_landmark' end, case when c.r_wikidata then 'wikidata_listed' end,
                          case when c.r_tall then 'tall_building' end, case when c.r_nrhp and p_use_nrhp then 'national_register' end], null)),
          'reason', 'Added from public data by rule; not yet researched. Qualifies as '
                    || array_to_string(array_remove(array[
                         case when c.r_landmark then 'an individual New York City landmark (' || array_to_string(c.lm_lps, ', ') || ')' end,
                         case when c.r_wikidata then 'a building with a Wikidata entry that lists its BIN (' || c.qid || ')' end,
                         case when c.r_tall then 'a tall building (roof height ' || round(c.roof_ft)::text || ' ft'
                              || case when c.roof_ft >= p_tall_ft then ', at least ' || p_tall_ft::text || ' ft'
                                      else ', at least ' || p_mid_ft::text || ' ft and built ' || c.built_year::text || ', between ' || p_mid_from::text || ' and ' || p_mid_to::text end || ')' end,
                         case when c.r_nrhp and p_use_nrhp then 'a National Register of Historic Places listing (' || c.nrhp_ref || ')' end], null), ' and ')
                    || '. Facts come from city, LPC and Wikidata records.'),
      'research', jsonb_build_object('stage', 'source_indexed', 'flags', jsonb_build_array('promoted_public_data')),
      'evidence',
          jsonb_build_array(jsonb_build_object('source_id', 'OTI-FOOT', 'url', null,
              'locator', 'BIN ' || c.bin || coalesce(' / BBL ' || c.bbl, ''), 'source_date', v_srcdate,
              'accessed_on', to_char(current_date, 'YYYY-MM-DD'),
              'paths', to_jsonb(array_remove(array['/borough', '/status', '/spatial',
                         case when c.yr_fp then '/dates/construction' end,
                         case when c.roof_ft is not null then '/measurements/heights/0' end], null)))) ||
          case when c.address is not null and btrim(c.address) <> '' then jsonb_build_array(jsonb_build_object(
              'source_id', 'DCP-PLUTO', 'url', null, 'locator', 'Tax lot address (PLUTO)', 'source_date', null,
              'accessed_on', to_char(current_date, 'YYYY-MM-DD'),
              'paths', to_jsonb(array_remove(array['/addresses', case when not c.nm_lpc and not c.nm_wd then '/canonical_name' end], null)))) else '[]'::jsonb end ||
          case when c.r_landmark then jsonb_build_array(jsonb_build_object(
              'source_id', 'LPC-SITES', 'url', null, 'locator', array_to_string(c.lm_lps, ' / '),
              'source_date', case when c.lm_date_ok then c.lm_desdate end, 'accessed_on', to_char(current_date, 'YYYY-MM-DD'),
              'paths', to_jsonb(array_remove(array['/significance', case when c.lm_date_ok then '/chronology/0' end,
                         case when c.nm_lpc then '/canonical_name' end], null)))) else '[]'::jsonb end ||
          case when c.r_wikidata then jsonb_build_array(jsonb_build_object(
              'source_id', 'WIKIDATA', 'url', 'https://www.wikidata.org/wiki/' || c.qid, 'locator', c.qid, 'source_date', null,
              'accessed_on', to_char(current_date, 'YYYY-MM-DD'),
              'paths', to_jsonb(array_remove(array['/significance', case when c.nm_wd then '/canonical_name' end,
                         case when not c.yr_fp and c.wd_year is not null then '/dates/construction' end], null)))) else '[]'::jsonb end ||
          case when c.r_nrhp and p_use_nrhp then jsonb_build_array(jsonb_build_object(
              'source_id', 'NPS-NRHP', 'url', null, 'locator', 'NRHP reference ' || c.nrhp_ref, 'source_date', null,
              'accessed_on', to_char(current_date, 'YYYY-MM-DD'), 'paths', jsonb_build_array('/significance'))) else '[]'::jsonb end,
      'alternatives', null) as profile
    from c;

  select count(*) into v_n from promo_chunk;
  select count(*) into v_bad from promo_chunk where cardinality(profile_problems(profile)) > 0;
  if v_bad > 0 then
    raise exception 'promotion aborted: % generated records are invalid, e.g. %', v_bad,
      (select array_to_string(profile_problems(profile), '; ') from promo_chunk where cardinality(profile_problems(profile)) > 0 limit 1);
  end if;
  -- Never create a second building for a BIN that is already there (belt and braces; promotion_candidates excludes these).
  if exists (select 1 from promo_chunk p join building_identifiers i on i.scheme = 'bin' and i.value = p.bin) then
    raise exception 'promotion aborted: a BIN in this chunk is already in the catalog';
  end if;

  insert into buildings (id, entity_kind, name, profile) select nid, 'building', nm, profile from promo_chunk;
  perform refresh_buildings(array(select nid from promo_chunk));

  select count(*) into v_bad from promo_chunk p
   where not exists (select 1 from building_identifiers i where i.building_id = p.nid and i.scheme = 'bin' and i.value = p.bin);
  if v_bad > 0 then raise exception 'promotion aborted: % new buildings did not get their BIN identifier', v_bad; end if;

  insert into promoted_buildings (building_id, batch, bin, rules) select nid, p_batch, bin, rules from promo_chunk;
  insert into change_log (table_name, row_id, op, field, new_value, actor)
  select 'buildings', nid, 'insert', 'promotion', jsonb_build_object('batch', p_batch, 'rules', rules), 'promote:' || p_batch from promo_chunk;

  return v_stats || jsonb_build_object('dry_run', false, 'inserted', v_n, 'batch', p_batch,
                                       'remaining', (v_stats ->> 'new')::integer - v_n);
end
$$;

-- Removes buildings promoted in one batch (at most p_limit per call; call again until it reports 0 remaining).
-- Touches only buildings listed in promoted_buildings for that batch. Refuses, changing nothing, if any of them has
-- gained photos, claims, candidates, holds, relationships from other buildings or any change not made by the promotion.
create function catalog.rollback_promotion(p_batch text, p_actor text, p_dry_run boolean default true, p_limit integer default 500)
returns jsonb language plpgsql set search_path = catalog, public as $$
declare
  v_ids text[]; v_total integer; v_blockers jsonb;
begin
  if not exists (select 1 from promotion_batches where batch = p_batch) then raise exception 'unknown batch %', p_batch; end if;
  if coalesce(p_actor, '') = '' then raise exception 'an actor name is required'; end if;
  select count(*) into v_total from promoted_buildings where batch = p_batch;
  v_ids := array(select building_id from promoted_buildings where batch = p_batch order by building_id limit p_limit);

  v_blockers := jsonb_build_object(
    'photos', (select count(*) from photos where building_id = any (v_ids)),
    'holds', (select count(*) from holds where building_id = any (v_ids)),
    'claims', (select count(*) from proposed_claims where building_id = any (v_ids)),
    'photo_candidates', (select count(*) from photo_candidates where building_id = any (v_ids)),
    'candidates_matched', (select count(*) from candidates where matched_building_id = any (v_ids)),
    'relationships_from_other_buildings', (select count(*) from building_relationships r where r.to_id = any (v_ids) and not (r.from_id = any (v_ids))),
    'changes_not_by_promotion', (select count(*) from change_log c where c.table_name in ('buildings', 'photos') and c.row_id = any (v_ids) and c.actor not like 'promote:%'));
  if exists (select 1 from jsonb_each_text(v_blockers) where value::integer > 0) then
    raise exception 'rollback refused for batch %: %', p_batch, v_blockers;
  end if;
  if p_dry_run then return jsonb_build_object('dry_run', true, 'batch', p_batch, 'in_batch', v_total, 'would_remove', cardinality(v_ids)); end if;

  insert into change_log (table_name, row_id, op, field, old_value, actor)
  select 'buildings', pb.building_id, 'delete', 'promotion', jsonb_build_object('batch', p_batch, 'rules', pb.rules, 'bin', pb.bin), p_actor
    from promoted_buildings pb where pb.building_id = any (v_ids);
  delete from tasks where building_id = any (v_ids) and status = 'open';
  delete from buildings where id = any (v_ids) and id in (select building_id from promoted_buildings where batch = p_batch);
  return jsonb_build_object('dry_run', false, 'batch', p_batch, 'removed', cardinality(v_ids), 'remaining', v_total - cardinality(v_ids));
end
$$;

revoke all on function catalog.promote_title(text), catalog.promotion_candidates(numeric, numeric, integer, integer, boolean),
  catalog.promote_buildings(text, boolean, numeric, numeric, integer, integer, boolean, integer, text, boolean),
  catalog.rollback_promotion(text, text, boolean, integer) from public;
