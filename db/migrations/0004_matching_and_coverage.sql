-- 0004 matching and coverage: the tools that make growing the catalog systematic.
--   match_building()   "is this already in the catalog?"  (used before adding anything new)
--   building_coverage  how complete each building's record is
--   task_gaps          the list of missing facts, turned into agent work by seed_tasks()
--   claim_next_task()  hands an agent the next job; two agents can never get the same one

-- ---- match_building -------------------------------------------------------------------------------
-- Gives every existing building that looks like the input a score from 0 to 1 and the reasons.
-- Signals are weighted so that no weak signal can reach a confident match on its own:
--   BIN match 1.0 (a BIN names one building) | same tax lot 0.5 | name up to 0.5 | address up to 0.4 |
--   within 60 m 0.3, within 150 m 0.15.
-- Rule of thumb: a BIN match (1.0) is definitive. 0.8 or more (for example name plus location) is very
-- likely the same building. 0.4 to 0.8 needs a person or agent to look. Under 0.4, treat it as a
-- different building. A shared address alone must never merge two buildings (it tops out at 0.4).
create function match_building(
  p_bin text default null, p_bbl text default null, p_name text default null,
  p_address text default null, p_lon double precision default null, p_lat double precision default null
) returns table (building_id text, name text, score numeric, reasons text)
language sql stable set search_path = catalog, public as $$
  with pt as (
    select case when p_lon is not null and p_lat is not null
                then st_setsrid(st_makepoint(p_lon, p_lat), 4326) end as g
  ),
  signals as (
    select i.building_id as bid, 1.0::numeric as w, 'BIN match'::text as why
      from building_identifiers i where p_bin is not null and i.scheme = 'bin' and i.value = p_bin
    union all
    select i.building_id, 0.5, 'same tax lot (BBL)'
      from building_identifiers i where p_bbl is not null and i.scheme = 'bbl' and i.value = p_bbl
    union all
    select n.building_id, (max(similarity(n.name, p_name)) * 0.5)::numeric,
           'name similarity ' || round(max(similarity(n.name, p_name))::numeric, 2)
      from building_names n where p_name is not null and n.name % p_name group by n.building_id
    union all
    select a.building_id, (max(similarity(a.text, p_address)) * 0.4)::numeric,
           'address similarity ' || round(max(similarity(a.text, p_address))::numeric, 2)
      from building_addresses a where p_address is not null and a.text % p_address group by a.building_id
    union all
    select near.id, case when near.d <= 60 then 0.3 else 0.15 end::numeric, 'within ' || round(near.d) || ' m'
      from (select b.id, st_distance(b.point::geography, pt.g::geography) as d
              from buildings b, pt
             where pt.g is not null and b.point is not null and st_dwithin(b.point, pt.g, 0.003)) near
     where near.d <= 150
  )
  select s.bid, b.name, least(1, sum(s.w))::numeric(4,2), string_agg(s.why, '; ' order by s.w desc)
    from signals s join buildings b on b.id = s.bid
   group by s.bid, b.name
   order by 3 desc, 2
   limit 10
$$;

-- ---- coverage ---------------------------------------------------------------------------------------
-- One row per building with yes/no flags for the facts a good record has, and a depth_score (0-10).
create view building_coverage as
with base as (
  select b.id, b.name, b.borough, b.status, b.significance_tier,
         b.point is not null                                     as has_point,
         b.built_year is not null                                as has_built_year,
         b.building_type is not null                             as has_building_type,
         coalesce(cardinality(b.styles), 0) > 0                  as has_style,
         exists (select 1 from building_people p where p.building_id = b.id and p.role ilike '%architect%') as has_architect,
         coalesce(b.overview, '') <> ''                          as has_overview,
         case when jsonb_typeof(b.fun_facts) = 'array' then jsonb_array_length(b.fun_facts) > 0 else false end as has_fun_facts,
         exists (select 1 from building_identifiers i where i.building_id = b.id and i.scheme = 'bin') as has_bin,
         (select count(*) from photos ph where ph.building_id = b.id) as photo_count,
         (select ph.kind from photos ph where ph.building_id = b.id order by ph.position limit 1) as lead_photo_kind,
         (select count(*) from evidence e where e.building_id = b.id) as evidence_count
    from buildings b
   where b.entity_kind = 'building'
)
select base.*,
       (base.photo_count > 0) as has_photo,
       (base.lead_photo_kind = 'modern') as has_modern_lead_photo,
       (base.has_point::int + base.has_built_year::int + base.has_building_type::int + base.has_style::int
        + base.has_architect::int + base.has_overview::int + base.has_fun_facts::int + base.has_bin::int
        + (base.photo_count > 0)::int + (base.evidence_count >= 2)::int) as depth_score
  from base;

-- ---- gaps and the task queue ------------------------------------------------------------------------
create view task_gaps as
with t as (
  select c.*, case c.significance_tier when 'iconic' then 10 when 'significant' then 50
                                       when 'locally_significant' then 70 else 90 end as pri
    from building_coverage c
),
gaps as (
  select 'find_photo'::text as kind, id as building_id, null::text as field, pri from t
   where not has_photo and status = 'standing'
  union all
  select 'enrich_field', id, '/spatial/point', pri from t
   where not has_point and status = 'standing'
  union all
  select 'enrich_field', id, '/dates/construction', pri from t
   where not has_built_year and status in ('standing','demolished','destroyed','ruins','lost_unspecified')
  union all
  select 'enrich_field', t.id, '/dates/demolition', t.pri
    from t join buildings b on b.id = t.id
   where b.demolished_year is null and t.status in ('demolished','destroyed')
  union all
  select 'enrich_field', id, '/people/architect', pri from t
   where not has_architect and status in ('standing','demolished')
  union all
  select 'enrich_field', id, '/architecture/building_type', pri from t
   where not has_building_type
  union all
  select 'enrich_field', id, '/overview', pri + 5 from t
   where not has_overview and status <> 'unknown'
)
select kind, building_id, field, pri as priority,
       kind || ':' || building_id || ':' || coalesce(field, '') as dedupe_key
  from gaps;

-- Turns today's gaps into open tasks and closes tasks whose gap has been filled. Safe to re-run.
-- Only touches tasks it created itself (payload.seeded = true), never hand-made ones.
create function seed_tasks() returns table (opened integer, closed integer)
language plpgsql set search_path = catalog, public as $$
declare n_open integer; n_closed integer;
begin
  insert into tasks (kind, building_id, field, priority, dedupe_key, payload)
  select g.kind, g.building_id, g.field, g.priority, g.dedupe_key, '{"seeded": true}'::jsonb
    from task_gaps g
  on conflict (dedupe_key) where status in ('open','claimed') do nothing;
  get diagnostics n_open = row_count;

  update tasks t set status = 'done', completed_at = now(), result_note = 'gap no longer present'
   where t.status = 'open' and t.payload ->> 'seeded' = 'true'
     and not exists (select 1 from task_gaps g where g.dedupe_key = t.dedupe_key);
  get diagnostics n_closed = row_count;
  return query select n_open, n_closed;
end
$$;

-- Hands out the next open task (lowest priority number first). `for update skip locked` means two
-- agents asking at the same moment each get a different task. Returns no row when the queue is empty.
create function claim_next_task(p_run bigint, p_kind text default null)
returns setof tasks
language sql security definer set search_path = catalog, public as $$
  update tasks set status = 'claimed', claimed_by = p_run, claimed_at = now()
   where id = (select id from tasks
                where status = 'open' and (p_kind is null or kind = p_kind)
                order by priority, id
                limit 1
                for update skip locked)
  returning *
$$;

-- Closes a task the caller holds. p_status is one of done, blocked, wont_do (or open to hand it back).
create function finish_task(p_task bigint, p_run bigint, p_status text, p_note text default null)
returns void
language plpgsql security definer set search_path = catalog, public as $$
begin
  if p_status not in ('done','blocked','wont_do','open') then
    raise exception 'finish_task: status must be done, blocked, wont_do or open';
  end if;
  update tasks
     set status = p_status,
         result_note = p_note,
         completed_at = case when p_status = 'open' then null else now() end,
         claimed_by = case when p_status = 'open' then null else claimed_by end,
         claimed_at = case when p_status = 'open' then null else claimed_at end
   where id = p_task and claimed_by = p_run and status = 'claimed';
  if not found then raise exception 'finish_task: task % is not claimed by run %', p_task, p_run; end if;
end
$$;

-- Frees tasks whose agent went quiet (a crashed run), so someone else can pick them up.
create function release_stale_tasks(p_older_than interval default interval '2 hours') returns integer
language plpgsql security definer set search_path = catalog, public as $$
declare n integer;
begin
  update tasks set status = 'open', claimed_by = null, claimed_at = null
   where status = 'claimed' and claimed_at < now() - p_older_than;
  get diagnostics n = row_count;
  return n;
end
$$;

revoke all on function claim_next_task(bigint, text), finish_task(bigint, bigint, text, text),
                       release_stale_tasks(interval), seed_tasks() from public;
grant execute on function match_building(text, text, text, text, double precision, double precision) to catalog_reader;
grant execute on function claim_next_task(bigint, text), finish_task(bigint, bigint, text, text) to catalog_agent;
