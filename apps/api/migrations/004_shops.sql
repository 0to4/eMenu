-- Multi-shop: each shop has one owner (a Better Auth user); each menu item belongs to one shop.
CREATE TABLE shop (
  id TEXT PRIMARY KEY NOT NULL
    CHECK (
      length(id) = 36
      AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-'
      AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-'
      AND length(replace(id, '-', '')) = 32
      AND lower(replace(id, '-', '')) NOT GLOB '*[^0-9a-f]*'
    ),
  -- Deleting a user who still owns a shop is refused, so a whole menu cannot vanish by accident.
  owner_id TEXT NOT NULL REFERENCES user (id) ON DELETE RESTRICT,
  -- Public URL name: /s/<slug>.
  slug TEXT NOT NULL UNIQUE
    CHECK (
      length(slug) BETWEEN 3 AND 60
      AND slug NOT GLOB '*[^a-z0-9-]*'
      AND slug NOT GLOB '-*' AND slug NOT GLOB '*-'
      AND slug NOT GLOB '*--*'
    ),
  name TEXT NOT NULL CHECK (name = trim(name) AND length(name) BETWEEN 1 AND 120),
  -- E.164, e.g. +959123456789.
  phone TEXT CHECK (phone IS NULL OR (
    phone GLOB '+[1-9]*' AND substr(phone, 2) NOT GLOB '*[^0-9]*' AND length(phone) BETWEEN 8 AND 16
  )),
  address_line TEXT CHECK (address_line IS NULL OR (address_line = trim(address_line) AND length(address_line) BETWEEN 1 AND 300)),
  township TEXT CHECK (township IS NULL OR (township = trim(township) AND length(township) BETWEEN 1 AND 80)),
  region TEXT CHECK (region IS NULL OR (region = trim(region) AND length(region) BETWEEN 1 AND 80)),
  created_at TEXT NOT NULL CHECK (strftime('%Y-%m-%dT%H:%M:%fZ', created_at) = created_at),
  updated_at TEXT NOT NULL CHECK (strftime('%Y-%m-%dT%H:%M:%fZ', updated_at) = updated_at)
) STRICT;

CREATE INDEX shop_owner ON shop (owner_id);

-- menu_items rebuilt with shop_id (SQLite cannot add a NOT NULL foreign-key column in place).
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
  shop_id TEXT NOT NULL REFERENCES shop (id) ON DELETE CASCADE,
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
  is_halal INTEGER NOT NULL DEFAULT 0 CHECK (is_halal IN (0, 1)),
  is_vegetarian INTEGER NOT NULL DEFAULT 0 CHECK (is_vegetarian IN (0, 1)),
  is_vegan INTEGER NOT NULL DEFAULT 0
    CHECK (is_vegan IN (0, 1) AND (is_vegan = 0 OR is_vegetarian = 1)),
  spice_level INTEGER NOT NULL DEFAULT 0 CHECK (spice_level BETWEEN 0 AND 3),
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
