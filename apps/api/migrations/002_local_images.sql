CREATE TABLE menu_items_next (
  id TEXT PRIMARY KEY NOT NULL
    CHECK (
      length(id) = 36
      AND substr(id, 9, 1) = '-'
      AND substr(id, 14, 1) = '-'
      AND substr(id, 19, 1) = '-'
      AND substr(id, 24, 1) = '-'
      AND length(replace(id, '-', '')) = 32
      AND lower(replace(id, '-', '')) NOT GLOB '*[^0-9a-f]*'
    ),
  name TEXT NOT NULL
    CHECK (name = trim(name) AND length(name) BETWEEN 1 AND 120),
  description TEXT
    CHECK (description IS NULL OR (
      description = trim(description) AND length(description) BETWEEN 1 AND 2000
    )),
  price_minor INTEGER NOT NULL
    CHECK (price_minor BETWEEN 0 AND 2147483647),
  image_url TEXT
    CHECK (image_url IS NULL OR (
      image_url = trim(image_url)
      AND length(image_url) BETWEEN 9 AND 2048
      AND (image_url GLOB 'https://?*' OR image_url GLOB '/api/images/?*')
    )),
  created_at TEXT NOT NULL
    CHECK (
      length(created_at) = 24
      AND created_at GLOB '????-??-??T??:??:??.???Z'
      AND strftime('%Y-%m-%dT%H:%M:%fZ', created_at) IS NOT NULL
      AND strftime('%Y-%m-%dT%H:%M:%fZ', created_at) = created_at
    ),
  updated_at TEXT NOT NULL
    CHECK (
      length(updated_at) = 24
      AND updated_at GLOB '????-??-??T??:??:??.???Z'
      AND strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) IS NOT NULL
      AND strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) = updated_at
    )
) STRICT;

INSERT INTO menu_items_next (id, name, description, price_minor, image_url, created_at, updated_at)
SELECT id, name, description, price_minor, image_url, created_at, updated_at FROM menu_items;
DROP TABLE menu_items;
ALTER TABLE menu_items_next RENAME TO menu_items;
CREATE INDEX menu_items_created_at_id ON menu_items (created_at, id);

-- Replace only the original sample-image URLs on the 30 deterministic seed rows.
-- Manager edits to names, prices, descriptions, or custom images are preserved.
UPDATE menu_items
SET image_url = '/api/images/' || CASE CAST(substr(id, -12) AS INTEGER) % 10
    WHEN 0 THEN 'images.jpeg'
    ELSE 'images%20(' || (CAST(substr(id, -12) AS INTEGER) % 10) || ').jpeg'
  END,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id GLOB 'e6e00000-0000-4000-8000-????????????'
  AND CAST(substr(id, -12) AS INTEGER) BETWEEN 1 AND 30
  AND image_url = 'https://picsum.photos/200/300';
