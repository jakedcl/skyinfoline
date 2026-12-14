-- Run manually on Neon main after migration 0019 is applied. Not part of db:migrate.
--
-- Corrects nyc-1f914c67-e9e0-4759-8ef4-b894abcc6a94 (60 Water Street, BIN 3398406, BBL 3000360001, Wikidata Q20857785),
-- which was misnamed "Brooklyn Bridge" after promotion picked up LPC designation LP-00098 from a bridge lot on the
-- same BIN. Rebuilding facts after the rename drops the stray designation from this building.

select catalog.rename_building(
  'nyc-1f914c67-e9e0-4759-8ef4-b894abcc6a94',
  '60 Water Street',
  'WIKIDATA',
  'Q20857785',
  'jake',
  'Wrong canonical_name from BIN-only LPC join; building is 60 Water Street per Wikidata.'
);

select * from catalog.build_official_facts();
select catalog.build_wikidata_facts();