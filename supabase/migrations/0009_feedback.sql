BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- Masukan terpisah dari Room dan tidak ikut Realtime.
CREATE TABLE public.feedback_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL CHECK (kind IN ('bug','idea','suggestion')),
  topic text NOT NULL CHECK (topic IN ('ocr','total','items','payment','room','ui','other')),
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 10 AND 1000),
  email text CHECK (char_length(email) BETWEEN 3 AND 254),
  context text NOT NULL CHECK (context IN ('home','room','scan','review')),
  error_code text CHECK (char_length(error_code) <= 40),
  device text CHECK (char_length(device) <= 60),
  app_version text CHECK (char_length(app_version) <= 12),
  attachment text NOT NULL DEFAULT 'none' CHECK (attachment IN ('none','pending','ready')),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','review','working','done','duplicate')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high')),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 2000),
  revision int NOT NULL DEFAULT 0 CHECK (revision >= 0)
);
CREATE INDEX feedback_by_date ON public.feedback_reports (created_at DESC, id);

CREATE TABLE public.feedback_admin_sessions (
  digest text PRIMARY KEY CHECK (digest ~ '^[a-f0-9]{64}$'),
  owner_id uuid NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '1 hour')
);
CREATE TABLE public.feedback_limits (
  bucket text NOT NULL,
  at_time timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX feedback_limit_idx ON public.feedback_limits(bucket, at_time);

ALTER TABLE public.feedback_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback_admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.feedback_reports, public.feedback_admin_sessions, public.feedback_limits
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.feedback_reports, public.feedback_admin_sessions,
  public.feedback_limits TO service_role;

-- Serialisasi per bucket agar batas tetap berlaku di beberapa instance Vercel.
CREATE FUNCTION public.take_feedback_slot(p_bucket text, p_limit int, p_seconds int)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF p_bucket IS NULL OR length(p_bucket) > 100 OR p_limit NOT BETWEEN 1 AND 500
     OR p_seconds NOT BETWEEN 1 AND 86400 THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_bucket, 0));
  DELETE FROM public.feedback_limits WHERE bucket = p_bucket
    AND at_time <= clock_timestamp() - make_interval(secs => p_seconds);
  IF (SELECT count(*) FROM public.feedback_limits WHERE bucket = p_bucket) >= p_limit
    THEN RETURN false; END IF;
  INSERT INTO public.feedback_limits(bucket) VALUES (p_bucket);
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.take_feedback_slot(text,int,int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.take_feedback_slot(text,int,int) TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('feedback', 'feedback', false, 1048576, ARRAY['image/jpeg']);
-- Tetap privat walau ada policy permisif untuk bucket lain.
CREATE POLICY feedback_private ON storage.objects AS RESTRICTIVE FOR ALL TO anon, authenticated
  USING (bucket_id <> 'feedback') WITH CHECK (bucket_id <> 'feedback');
NOTIFY pgrst, 'reload schema';
COMMIT;
