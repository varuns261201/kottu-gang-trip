-- 005: Things to do now comes from the itinerary; remove the old starter list (none were user-added)
DELETE FROM docs WHERE col='places';
UPDATE meta SET value=CAST(CAST(value AS INTEGER)+1 AS TEXT) WHERE key='version';
