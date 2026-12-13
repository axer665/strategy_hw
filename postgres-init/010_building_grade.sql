-- Грейд здания (1..6) для UI каталога построек; хранится на каждой строке уровня.
-- Для одного building_type обычно одинаковый grade на всех level; по умолчанию 1.

ALTER TABLE building_level_row
    ADD COLUMN IF NOT EXISTS grade INTEGER NOT NULL DEFAULT 1;

ALTER TABLE building_level_row
    DROP CONSTRAINT IF EXISTS building_level_row_grade_check;

ALTER TABLE building_level_row
    ADD CONSTRAINT building_level_row_grade_check
    CHECK (grade >= 1 AND grade <= 6);

UPDATE building_level_row SET grade = 1 WHERE grade IS NULL OR grade < 1 OR grade > 6;
