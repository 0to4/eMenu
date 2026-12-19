-- Dietary attributes. 0 means "not marked", not "confirmed not".
-- Existing rows keep every other field and start unmarked.
ALTER TABLE menu_items ADD COLUMN is_halal INTEGER NOT NULL DEFAULT 0
  CHECK (is_halal IN (0, 1));
ALTER TABLE menu_items ADD COLUMN is_vegetarian INTEGER NOT NULL DEFAULT 0
  CHECK (is_vegetarian IN (0, 1));
-- A vegan item is always vegetarian.
ALTER TABLE menu_items ADD COLUMN is_vegan INTEGER NOT NULL DEFAULT 0
  CHECK (is_vegan IN (0, 1) AND (is_vegan = 0 OR is_vegetarian = 1));
-- 0 not spicy, 1 mild, 2 medium, 3 hot.
ALTER TABLE menu_items ADD COLUMN spice_level INTEGER NOT NULL DEFAULT 0
  CHECK (spice_level BETWEEN 0 AND 3);
