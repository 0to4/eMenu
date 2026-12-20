-- eMenu schema on Neon Lakebase Postgres. Better Auth creates its own tables ("user", account,
-- session, verification) first; this file adds the app tables. It replaces the five SQLite
-- migrations (001–005), which built the same end state step by step.

-- Shops. Public URL /s/<slug>.
CREATE TABLE shop (
  id uuid PRIMARY KEY,
  slug text NOT NULL,
  name text NOT NULL,
  phone text,
  address_line text,
  township text,
  region text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shop_slug_key UNIQUE (slug),
  CONSTRAINT shop_slug_format CHECK (length(slug) BETWEEN 3 AND 60 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT shop_name_check CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 120),
  -- E.164, e.g. +959123456789.
  CONSTRAINT shop_phone_check CHECK (phone IS NULL OR phone ~ '^\+[1-9][0-9]{6,14}$'),
  CONSTRAINT shop_address_check CHECK (address_line IS NULL OR (address_line = btrim(address_line) AND length(address_line) BETWEEN 1 AND 300)),
  CONSTRAINT shop_township_check CHECK (township IS NULL OR (township = btrim(township) AND length(township) BETWEEN 1 AND 80)),
  CONSTRAINT shop_region_check CHECK (region IS NULL OR (region = btrim(region) AND length(region) BETWEEN 1 AND 80))
);

-- Role-based access: a real ENUM in Postgres.
CREATE TYPE shop_role AS ENUM ('OWNER', 'MANAGER');

-- Many-to-many between shop and user.
CREATE TABLE shop_member (
  shop_id uuid NOT NULL REFERENCES shop (id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  role shop_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shop_member_pkey PRIMARY KEY (shop_id, user_id)
);
CREATE INDEX shop_member_user ON shop_member (user_id);

-- A shop always keeps at least one OWNER: refuse removing or demoting the last one, including the
-- cascade when a user account is deleted, but not when the shop itself is deleted (the shop row is
-- already gone when its cascade runs). Locking the shop row serialises concurrent owner changes,
-- so two owners demoting each other at the same moment cannot leave the shop with none.
CREATE FUNCTION shop_member_keep_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.role = 'OWNER' AND (TG_OP = 'DELETE' OR NEW.role <> 'OWNER' OR NEW.shop_id <> OLD.shop_id) THEN
    PERFORM 1 FROM shop WHERE id = OLD.shop_id FOR UPDATE;
    IF FOUND AND (SELECT count(*) FROM shop_member WHERE shop_id = OLD.shop_id AND role = 'OWNER') = 1 THEN
      RAISE EXCEPTION 'A shop must keep at least one OWNER.' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER shop_member_keep_owner
BEFORE DELETE OR UPDATE OF role, shop_id ON shop_member
FOR EACH ROW EXECUTE FUNCTION shop_member_keep_owner();

-- Menu items, one shop each.
CREATE TABLE menu_items (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES shop (id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  price_minor integer NOT NULL,
  -- Absolute HTTPS URL, a bundled sample image (/api/images/...), or an upload in Neon Object
  -- Storage (/api/media/<object key>).
  image_url text,
  is_halal boolean NOT NULL DEFAULT false,
  is_vegetarian boolean NOT NULL DEFAULT false,
  is_vegan boolean NOT NULL DEFAULT false,
  spice_level smallint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT menu_items_name_check CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 120),
  CONSTRAINT menu_items_description_check CHECK (description IS NULL OR (description = btrim(description) AND length(description) BETWEEN 1 AND 2000)),
  CONSTRAINT menu_items_price_check CHECK (price_minor BETWEEN 0 AND 2147483647),
  CONSTRAINT menu_items_image_url_check CHECK (image_url IS NULL OR (
    image_url = btrim(image_url) AND length(image_url) BETWEEN 9 AND 2048
    AND (image_url LIKE 'https://_%' OR image_url LIKE '/api/images/_%' OR image_url LIKE '/api/media/_%')
  )),
  CONSTRAINT menu_items_spice_check CHECK (spice_level BETWEEN 0 AND 3),
  -- A vegan item is always vegetarian.
  CONSTRAINT menu_items_vegan_requires_vegetarian CHECK (NOT is_vegan OR is_vegetarian)
);
CREATE INDEX menu_items_shop_order ON menu_items (shop_id, created_at, id);
