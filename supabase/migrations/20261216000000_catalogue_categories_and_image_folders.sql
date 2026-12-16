-- Product catalogue clean-up for the dealer catalogue.
-- Only product and variant records change; saved quotations and invoices keep
-- what they were issued with.

-- 1. Product images moved to folders without supplier names
--    (the old paths still work through a rewrite in next.config.ts).
UPDATE "variants"
SET "image_key" = regexp_replace(
  replace("image_key", '/products/phlipton/', '/products/cat-a/'),
  '(/|-)pn-', '\1', 'gi'
)
WHERE "image_key" LIKE '/products/phlipton/%';

UPDATE "variants"
SET "image_key" = replace("image_key", '/products/varni/', '/products/noviq/')
WHERE "image_key" LIKE '/products/varni/%';

-- 2. Items that were filed under the wrong category.
UPDATE "products" SET "subcategory" = 'Smart home gateways'
WHERE "category" = 'Gateways' AND "subcategory" = 'Switch panels';

UPDATE "products" SET "category" = 'Smart switch accessories', "subcategory" = 'Custom icons and panels'
WHERE "name" ILIKE '%custom icon%';

UPDATE "products" SET "subcategory" = 'Dimmer panels'
WHERE "category" = 'Smart switches' AND "subcategory" = 'Switch panels' AND "name" ILIKE '%dimmer%';

UPDATE "products" SET "category" = 'Sensors and controls', "subcategory" = 'IR remotes'
WHERE "category" = 'Smart switches' AND "subcategory" = 'Switch panels' AND "name" ILIKE '%ir blaster%';

UPDATE "products" SET "category" = 'Smart switch accessories', "subcategory" = 'Remotes'
WHERE "category" = 'Smart switches' AND "subcategory" = 'Switch panels' AND "name" ILIKE '%remote r1%';

UPDATE "products" SET "subcategory" = 'Hotel room controls'
WHERE "category" = 'Smart switches' AND "subcategory" = 'Switch panels' AND "name" ILIKE '%keytag%';

UPDATE "products" SET "subcategory" = 'Switch and socket panels'
WHERE "category" = 'Smart switches' AND "subcategory" = 'Switch panels' AND "name" ILIKE '%usb charger%';

UPDATE "products" SET "category" = 'Video door phones', "subcategory" = 'Video doorbells'
WHERE "category" = 'Doorbells';

UPDATE "products" SET "category" = 'Door locks', "subcategory" = 'Lock spares'
WHERE "category" = 'Door lock accessories';
