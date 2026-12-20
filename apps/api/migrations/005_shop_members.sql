-- Many-to-many between shop and user, with a role per membership.
-- Replaces shop.owner_id. Runs with foreign keys OFF (see migrateMenu): dropping the old shop
-- table with them ON would cascade-delete every menu item.

CREATE TABLE shop_member (
  shop_id TEXT NOT NULL REFERENCES shop (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user (id) ON DELETE CASCADE,
  -- SQLite has no ENUM type; the CHECK limits role to these two values.
  role TEXT NOT NULL CHECK (role IN ('OWNER', 'MANAGER')),
  created_at TEXT NOT NULL CHECK (strftime('%Y-%m-%dT%H:%M:%fZ', created_at) = created_at),
  PRIMARY KEY (shop_id, user_id)
) STRICT;

-- "Which shops is this user in?" (Shop Board, every manager request).
CREATE INDEX shop_member_user ON shop_member (user_id);

-- Every current owner becomes an OWNER member.
INSERT INTO shop_member (shop_id, user_id, role, created_at)
SELECT id, owner_id, 'OWNER', created_at FROM shop;

-- Rebuild shop without owner_id.
CREATE TABLE shop_next (
  id TEXT PRIMARY KEY NOT NULL
    CHECK (
      length(id) = 36
      AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-'
      AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-'
      AND length(replace(id, '-', '')) = 32
      AND lower(replace(id, '-', '')) NOT GLOB '*[^0-9a-f]*'
    ),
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

INSERT INTO shop_next (id, slug, name, phone, address_line, township, region, created_at, updated_at)
SELECT id, slug, name, phone, address_line, township, region, created_at, updated_at FROM shop;

DROP INDEX shop_owner;
DROP TABLE shop;
-- menu_items.shop_id and shop_member.shop_id reference "shop" by name, so they point at the new table.
ALTER TABLE shop_next RENAME TO shop;

-- A shop always keeps at least one OWNER (as owner_id ... RESTRICT guaranteed before).
-- These fire on removing or demoting the last owner, including when a user is deleted
-- (the membership CASCADE), but not when the shop itself is being deleted.
CREATE TRIGGER shop_member_keep_owner_delete
BEFORE DELETE ON shop_member
WHEN OLD.role = 'OWNER'
  AND EXISTS (SELECT 1 FROM shop WHERE id = OLD.shop_id)
  AND (SELECT count(*) FROM shop_member WHERE shop_id = OLD.shop_id AND role = 'OWNER') = 1
BEGIN
  SELECT RAISE(ABORT, 'A shop must keep at least one OWNER.');
END;

CREATE TRIGGER shop_member_keep_owner_update
BEFORE UPDATE OF role, shop_id ON shop_member
WHEN OLD.role = 'OWNER'
  AND (NEW.role <> 'OWNER' OR NEW.shop_id <> OLD.shop_id)
  AND (SELECT count(*) FROM shop_member WHERE shop_id = OLD.shop_id AND role = 'OWNER') = 1
BEGIN
  SELECT RAISE(ABORT, 'A shop must keep at least one OWNER.');
END;
