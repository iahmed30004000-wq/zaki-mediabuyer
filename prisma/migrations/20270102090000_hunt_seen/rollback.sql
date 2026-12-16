-- Rollback of 20270102090000_hunt_seen: drops the table (what the hunts had marked «seen» is lost; nothing else depends on it).
DROP TABLE "HuntSeen";
