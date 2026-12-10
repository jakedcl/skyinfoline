-- 0003 roles: least privilege.
-- Two group roles. They cannot log in; a login role (with its own password) is added to a group
-- when an agent or app needs database access.
--   catalog_reader  read everything in the catalog schema (the website, dashboards, read-only agents).
--   catalog_agent   reader, plus may add PROPOSALS (runs, tasks, candidates, claims, photo candidates).
--                 It can never write to the catalog tables, and can never mark its own work accepted.
-- The owner role (used by migrations and the loader) is the only one that changes the catalog.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'catalog_reader') then create role catalog_reader nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'catalog_agent')  then create role catalog_agent  nologin; end if;
end
$$;

grant catalog_reader to catalog_agent;

grant usage on schema catalog to catalog_reader;
grant select on all tables in schema catalog to catalog_reader;
alter default privileges in schema catalog grant select on tables to catalog_reader;

grant usage, select on all sequences in schema catalog to catalog_agent;
alter default privileges in schema catalog grant usage, select on sequences to catalog_agent;

-- Agents add rows, but only the columns that describe the proposal. Review columns and status
-- columns are left out, so only the owner (the reviewer) can accept, reject or match.
grant insert (agent, model, purpose, notes) on agent_runs to catalog_agent;
grant update (status, finished_at, notes) on agent_runs to catalog_agent;

grant insert (kind, building_id, field, payload, priority, dedupe_key) on tasks to catalog_agent;

grant insert (run_id, name, address, borough, bin, bbl, point, built_year, building_type,
              source_id, new_source, source_url, locator, quote, extra) on candidates to catalog_agent;

grant insert (run_id, building_id, candidate_id, field, value, source_id, new_source, locator, url,
              quote, confidence) on proposed_claims to catalog_agent;

grant insert (run_id, building_id, source_url, file_title, creator, license, license_url, depicted_date,
              identity_basis, verdict, reason) on photo_candidates to catalog_agent;
