-- Run manually on Neon main after migration 0020 is applied. Not part of db:migrate.
--
-- Rebuilds official facts with the relaxed LPC designation rules and writes change_log rows for each
-- lpc_designation fact that was not present immediately before the rebuild. Does not change building profiles;
-- use rename_building separately when a promoted name still needs correction.

select catalog.finish_lpc_designation_followup_0020('jake');
select catalog.build_wikidata_facts();