-- 0008_raw_prune.sql: keep the change history from growing without bound.
-- raw.changes keeps the old values of every changed or removed row, which is what makes monthly differences
-- visible, but a dataset-wide change (for example a new column) would keep a full copy of the dataset.
-- raw.prune_changes() drops the old values of changes older than the newest p_keep_loads loads per source,
-- keeping the fact that a row changed (key, kind, hashes) but not its old contents.
create function raw.prune_changes(p_keep_loads integer default 12) returns bigint
language plpgsql as $$
declare n bigint;
begin
  update raw.changes c set old_data = null
  where old_data is not null
    and c.load_id <= (
      select coalesce(min(id), 0) from (
        select id, row_number() over (partition by source order by id desc) rn
        from raw.loads where status = 'succeeded' and source = c.source
      ) recent where rn = p_keep_loads);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function raw.prune_changes(integer) from public;
