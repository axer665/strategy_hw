-- Особая продукция зданий (вместимость и длительность крафта на уровне), см. special_items в building_level_row.

ALTER TABLE building_level_row ADD COLUMN IF NOT EXISTS special_items JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Хижина рыбака: «Рыбий пузырь» (fish_bladder), вместимость = уровень, крафт 20 мин.
UPDATE building_level_row
SET special_items = jsonb_build_object(
    'fish_bladder',
    jsonb_build_object(
        'capacity', level::int,
        'craftMs', 1200000
    )
)
WHERE building_type = 'fisher_hut' AND level >= 1 AND level <= 5;
