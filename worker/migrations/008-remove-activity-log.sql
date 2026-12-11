-- 008: the admin "who signed in" list and activity log are gone – delete what they had recorded
DROP TABLE IF EXISTS activity;
DELETE FROM meta WHERE key LIKE 'seen:%';
UPDATE meta SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT) WHERE key = 'version';
