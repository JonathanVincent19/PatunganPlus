-- Jalankan setelah worker dan secret khusus cleanup tersedia.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

SELECT cron.schedule(
  'patungan-room-cleanup',
  '15 20 * * *', -- 03.15 WIB
  $job$
    SELECT net.http_post(
      url := 'https://sayxdmbkudkeipniovox.supabase.co/functions/v1/room-cleanup',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-room-cleanup-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets
          WHERE name = 'patungan_room_cleanup_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    );
  $job$
);
COMMIT;
