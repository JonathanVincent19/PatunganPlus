BEGIN;
SET LOCAL lock_timeout = '3s';

ALTER TABLE public.rooms ADD COLUMN IF NOT EXISTS short_retention boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.short_room_removals (
  slug_hash bytea PRIMARY KEY,
  removed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS short_room_removals_date_idx ON public.short_room_removals (removed_at);
ALTER TABLE public.short_room_removals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.short_room_removals FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.was_short_room_removed(p_slug text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.short_room_removals
    WHERE slug_hash = sha256(convert_to(p_slug, 'UTF8'))
      AND removed_at > now() - interval '30 days'
  );
$$;

CREATE OR REPLACE FUNCTION public.finish_room_cleanup(p_room_id uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  removed public.rooms%ROWTYPE;
BEGIN
  DELETE FROM public.rooms WHERE id = p_room_id AND cleanup_started_at IS NOT NULL
  RETURNING * INTO removed;
  IF NOT FOUND THEN RETURN false; END IF;

  IF removed.short_retention AND NOT removed.ever_had_bill THEN
    INSERT INTO public.short_room_removals (slug_hash)
    VALUES (sha256(convert_to(removed.slug, 'UTF8')))
    ON CONFLICT (slug_hash) DO UPDATE SET removed_at = now();
  END IF;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.prune_room_removal_notices()
RETURNS void LANGUAGE sql SET search_path = public AS $$
  DELETE FROM public.short_room_removals WHERE slug_hash IN (
    SELECT slug_hash FROM public.short_room_removals
    WHERE removed_at <= now() - interval '30 days'
    ORDER BY removed_at LIMIT 500
  );
$$;

REVOKE ALL ON FUNCTION public.was_short_room_removed(text), public.finish_room_cleanup(uuid),
  public.prune_room_removal_notices() FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.short_room_removals TO service_role;
GRANT EXECUTE ON FUNCTION public.was_short_room_removed(text), public.finish_room_cleanup(uuid),
  public.prune_room_removal_notices() TO service_role;
COMMIT;
