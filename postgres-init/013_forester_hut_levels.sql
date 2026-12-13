-- Уровни для дома лесника (3×3), восстановление леса.
INSERT INTO building_type_max_level (building_type, max_level) VALUES
    ('forester_hut', 5),
    ('forester_hut_oak', 5)
ON CONFLICT (building_type) DO NOTHING;

INSERT INTO building_level_row (building_type, level, tiles_w, tiles_h, worker_move_speed, work_duration_factor, production_factor, upgrade_cost)
SELECT * FROM (
    SELECT 'forester_hut'::varchar AS bt, g.l, 3, 3,
           5.0 + (g.l - 1) * 0.35,
           GREATEST(0.38, 1.0 - (g.l - 1) * 0.11),
           1.0 + (g.l - 1) * 0.1,
           CASE WHEN g.l = 1 THEN '{}'::jsonb
                ELSE jsonb_build_object('wood', 5 * g.l * g.l, 'planks', 3 * g.l * g.l) END
    FROM generate_series(1, 5) AS g(l)
    UNION ALL
    SELECT 'forester_hut_oak', g.l, 3, 3,
           5.0 + (g.l - 1) * 0.35,
           GREATEST(0.38, 1.0 - (g.l - 1) * 0.11),
           1.0 + (g.l - 1) * 0.1,
           CASE WHEN g.l = 1 THEN '{}'::jsonb
                ELSE jsonb_build_object('wood', 6 * g.l * g.l, 'planks', 4 * g.l * g.l) END
    FROM generate_series(1, 5) AS g(l)
) AS t(bt, l, tiles_w, tiles_h, worker_move_speed, work_duration_factor, production_factor, upgrade_cost)
ON CONFLICT (building_type, level) DO NOTHING;
