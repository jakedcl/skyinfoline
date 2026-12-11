-- 0010_ingest_role.sql: a least-privilege group role for the scheduled data refresh.
--
-- catalog_ingest can: read the catalog (as catalog_reader), stage and record loads in the raw layer, run
-- the functions that apply a load and rebuild derived tables, and rebuild the normalized-name tables.
-- It cannot change researched records (buildings, photos, sources...), review conflicts, or run the
-- write functions that publish changes (apply_claim, accept_candidate, publish_photo, review_conflict).
-- A login role for the GitHub Action is created separately and added to this group; its password is a
-- GitHub secret, never in the repo.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'catalog_ingest') then create role catalog_ingest nologin; end if;
end
$$;

grant catalog_reader to catalog_ingest;

-- Raw layer: read everything, add loads and staged rows. Applying a load goes through raw.apply_load().
grant usage on schema raw to catalog_ingest;
grant select on all tables in schema raw to catalog_ingest;
grant insert, update (status, finished_at, error) on raw.loads to catalog_ingest;
grant insert, delete on raw.stage to catalog_ingest;

-- These run with the owner's rights, so the ingest role needs only permission to call them.
alter function raw.ensure_source(text) security definer set search_path = pg_catalog, raw, pg_temp;
alter function raw.apply_load(bigint, numeric) security definer set search_path = pg_catalog, raw, pg_temp;
alter function raw.prune_changes(integer) security definer set search_path = pg_catalog, raw, pg_temp;
alter function catalog.build_official_facts() security definer set search_path = pg_catalog, catalog, raw, pg_temp;
grant execute on function raw.ensure_source(text), raw.apply_load(bigint, numeric), raw.prune_changes(integer),
  catalog.build_official_facts() to catalog_ingest;

-- Normalized names are derived tables the refresh rebuilds in full.
grant insert, delete, truncate on catalog.vocab, catalog.vocab_alias, catalog.building_terms to catalog_ingest;

-- Identity sequences behind the tables it inserts into.
grant usage on sequence raw.loads_id_seq, catalog.vocab_id_seq to catalog_ingest;
