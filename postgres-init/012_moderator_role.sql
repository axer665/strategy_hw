-- Роль модератора: ускорение игрового времени в онлайн-режиме (клиент + JWT).
-- Назначение: INSERT INTO user_roles (user_id, role_id)
--   SELECT '<uuid>', id FROM roles WHERE code = 'moderator';

INSERT INTO roles (code, name) VALUES
    ('moderator', 'Moderator')
ON CONFLICT (code) DO NOTHING;
