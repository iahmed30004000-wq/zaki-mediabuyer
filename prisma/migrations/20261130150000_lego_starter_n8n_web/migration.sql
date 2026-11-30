-- LEGO · L23: two starter systems the site can run pieces for itself: n8n (act) and the web (read an address). Additive: one new row, and «read» added to the web's capabilities only if it is not there.
INSERT INTO "SystemRow" ("id", "key", "name", "icon", "capabilities", "active", "order", "createdAt", "updatedAt")
VALUES ('sys_n8n', 'n8n', 'n8n', 'Workflow', ARRAY['act']::TEXT[], true, 27, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
UPDATE "SystemRow" SET "capabilities" = array_append("capabilities", 'read'), "updatedAt" = CURRENT_TIMESTAMP WHERE "key" = 'web' AND NOT ('read' = ANY("capabilities"));
