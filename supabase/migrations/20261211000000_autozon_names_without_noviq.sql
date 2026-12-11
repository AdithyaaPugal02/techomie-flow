-- Autozon products are sold under the Autozon name: drop the "Noviq " prefix
-- that the catalog import added to their names ("Noviq AUTOZON X" -> "AUTOZON X").
-- Only product and variant records change; saved quotations and invoices keep
-- the names they were issued with.

UPDATE "products"
SET "name" = regexp_replace("name", '^Noviq\s+(AUTOZON)', '\1', 'i'),
    "short_description" = regexp_replace("short_description", '^Noviq\s+(AUTOZON)', '\1', 'i'),
    "description" = regexp_replace("description", '^Noviq\s+(AUTOZON)', '\1', 'i')
WHERE "name" ~* '^Noviq\s+AUTOZON';

UPDATE "variants"
SET "name" = regexp_replace("name", '^Noviq\s+(AUTOZON)', '\1', 'i')
WHERE "name" ~* '^Noviq\s+AUTOZON';
