-- Keep only latest offline state per user, then enforce one row per user.
DELETE FROM offline_states older
USING offline_states newer
WHERE older.user_id IS NOT NULL
  AND newer.user_id = older.user_id
  AND (
      newer.updated_at > older.updated_at
      OR (newer.updated_at = older.updated_at AND newer.id::text > older.id::text)
  );

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_indexes
        WHERE schemaname = 'public'
          AND indexname = 'uniq_offline_states_user_id'
    ) THEN
        CREATE UNIQUE INDEX uniq_offline_states_user_id
            ON offline_states(user_id)
            WHERE user_id IS NOT NULL;
    END IF;
END $$;
