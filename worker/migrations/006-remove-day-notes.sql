-- 006: remove the generated "note" box from every day (disclaimers about traffic/estimates – not wanted)
UPDATE docs SET data = json_remove(data, '$.note') WHERE col = 'days';
UPDATE meta SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT) WHERE key = 'version';
