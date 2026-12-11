-- 0006_raw.sql: the raw layer for bulk public datasets (Phase 4, step 1).
--
-- raw.rows keeps every source row as delivered (columns can be dropped, never rewritten), keyed by a
-- source-specific key. It is partitioned by source, so each source is its own table. A load goes into
-- raw.stage first; raw.apply_load() then validates it and, in one transaction, adds new rows, updates
-- changed ones, marks vanished ones as removed, and records every difference in raw.changes.
-- Nothing in this schema is readable by the site or by agents.

create schema if not exists raw;

create table raw.loads (
  id bigint generated always as identity primary key,
  source text not null,
  dataset_id text,
  dataset_version text,            -- the publisher's own "last updated" stamp, as text
  source_updated_at timestamptz,
  retrieved_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  rows_fetched integer,
  rows_added integer,
  rows_changed integer,
  rows_removed integer,
  rows_unchanged integer,
  note text,
  error text
);
create index on raw.loads (source, id desc);

create table raw.rows (
  source text not null,
  key text not null,
  data jsonb not null,
  row_hash text not null,
  first_load bigint not null references raw.loads(id),
  last_changed_load bigint not null references raw.loads(id),
  removed_in_load bigint references raw.loads(id),
  primary key (source, key)
) partition by list (source);

create table raw.stage (
  load_id bigint not null references raw.loads(id),
  source text not null,
  key text not null,
  data jsonb not null,
  row_hash text not null,
  primary key (load_id, key)
);

create table raw.changes (
  load_id bigint not null references raw.loads(id),
  source text not null,
  key text not null,
  change text not null check (change in ('added', 'changed', 'removed')),
  old_hash text,
  new_hash text,
  old_data jsonb,                  -- kept for changed and removed rows so the difference is visible
  primary key (load_id, key)
);
create index on raw.changes (source, load_id);

-- One partition per source, created on first use.
create function raw.ensure_source(p_source text) returns void language plpgsql as $$
declare part text := 'rows_' || regexp_replace(lower(p_source), '[^a-z0-9]+', '_', 'g');
begin
  if p_source !~ '^[a-z0-9_]+$' then raise exception 'source name must be lowercase letters, digits and underscores'; end if;
  if to_regclass('raw.' || part) is null then
    execute format('create table raw.%I partition of raw.rows for values in (%L)', part, p_source);
  end if;
end $$;

-- Validates a staged load and applies it in one transaction. Refuses a load that is empty or much
-- smaller than the last good one (p_min_ratio), so a half-downloaded file can never replace good data.
create function raw.apply_load(p_load bigint, p_min_ratio numeric default 0.9) returns raw.loads
language plpgsql as $$
declare
  l raw.loads%rowtype;
  staged integer;
  live integer;
  n_added integer; n_changed integer; n_removed integer; n_same integer;
begin
  select * into l from raw.loads where id = p_load for update;
  if not found then raise exception 'load % does not exist', p_load; end if;
  if l.status <> 'running' then raise exception 'load % is already %', p_load, l.status; end if;

  select count(*) into staged from raw.stage where load_id = p_load;
  select count(*) into live from raw.rows where source = l.source and removed_in_load is null;
  if staged = 0 then raise exception 'load % staged no rows', p_load; end if;
  if live > 0 and staged < live * p_min_ratio then
    raise exception 'load % has % rows but % are live (minimum ratio %): refusing to apply', p_load, staged, live, p_min_ratio;
  end if;

  -- added: new key, or a key that had been removed and is back
  insert into raw.changes (load_id, source, key, change, new_hash)
  select p_load, s.source, s.key, 'added', s.row_hash
  from raw.stage s left join raw.rows r on r.source = s.source and r.key = s.key
  where s.load_id = p_load and (r.key is null or r.removed_in_load is not null);
  get diagnostics n_added = row_count;

  insert into raw.changes (load_id, source, key, change, old_hash, new_hash, old_data)
  select p_load, s.source, s.key, 'changed', r.row_hash, s.row_hash, r.data
  from raw.stage s join raw.rows r on r.source = s.source and r.key = s.key
  where s.load_id = p_load and r.removed_in_load is null and r.row_hash <> s.row_hash;
  get diagnostics n_changed = row_count;

  insert into raw.changes (load_id, source, key, change, old_hash, old_data)
  select p_load, r.source, r.key, 'removed', r.row_hash, r.data
  from raw.rows r
  where r.source = l.source and r.removed_in_load is null
    and not exists (select 1 from raw.stage s where s.load_id = p_load and s.key = r.key);
  get diagnostics n_removed = row_count;

  insert into raw.rows (source, key, data, row_hash, first_load, last_changed_load)
  select s.source, s.key, s.data, s.row_hash, p_load, p_load from raw.stage s
  where s.load_id = p_load
  on conflict (source, key) do update
    set data = excluded.data, row_hash = excluded.row_hash,
        last_changed_load = p_load, removed_in_load = null
    where raw.rows.row_hash <> excluded.row_hash or raw.rows.removed_in_load is not null;

  update raw.rows r set removed_in_load = p_load
  where r.source = l.source and r.removed_in_load is null
    and not exists (select 1 from raw.stage s where s.load_id = p_load and s.key = r.key);

  n_same := staged - n_added - n_changed;
  delete from raw.stage where load_id = p_load;
  update raw.loads set status = 'succeeded', finished_at = now(), rows_fetched = staged,
    rows_added = n_added, rows_changed = n_changed, rows_removed = n_removed, rows_unchanged = n_same
  where id = p_load returning * into l;
  return l;
end $$;

-- Locked down: only the owner (and the future ingest role) touch this schema.
revoke all on schema raw from public;
revoke all on all tables in schema raw from public;
revoke all on function raw.ensure_source(text), raw.apply_load(bigint, numeric) from public;
