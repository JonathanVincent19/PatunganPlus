-- ============================================================================
-- Patungan+ Security Hardening Migration (0002_security_hardening.sql)
-- ============================================================================
-- Mengunci search_path pada fungsi trigger set_updated_at untuk database yang
-- sudah terlanjur menjalankan migrasi 0001_initial_schema.sql.
-- ============================================================================

ALTER FUNCTION public.set_updated_at() SET search_path = public;
