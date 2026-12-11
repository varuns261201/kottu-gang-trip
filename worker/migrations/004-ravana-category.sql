-- 004: Ravana is the NYE club/party entry, not transport
UPDATE docs SET data=json_set(data,'$.category','Party & entry','$.description','Ravana Pool Club – NYE party entry') WHERE col='expenses' AND json_extract(data,'$.description')='Ravana';
UPDATE meta SET value=CAST(CAST(value AS INTEGER)+1 AS TEXT) WHERE key='version';
