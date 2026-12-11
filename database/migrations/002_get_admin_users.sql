-- ====================================================================
-- WORDLY: Migration 002 - Admin Users Directory RPC
-- Fixes ambiguous column references ("id", "role") in PL/pgSQL
-- and includes all auth.users via LEFT JOIN to profiles.
-- ====================================================================

CREATE OR REPLACE FUNCTION public.get_admin_users()
RETURNS TABLE (
  id uuid,
  email text,
  username text,
  display_name text,
  role text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  words_learned bigint
)
SECURITY DEFINER
SET search_path = public, pg_temp
LANGUAGE plpgsql
AS $$
BEGIN
  -- Verify admin role without ambiguous output column names
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: Admin role required';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    u.email::text,
    COALESCE(p.username, split_part(COALESCE(u.email, 'user'), '@', 1))::text,
    COALESCE(p.display_name, p.username, split_part(COALESCE(u.email, 'user'), '@', 1))::text,
    COALESCE(p.role, 'user')::text,
    COALESCE(p.created_at, u.created_at),
    u.last_sign_in_at,
    COALESCE(
      (
        SELECT COUNT(*)
        FROM public.user_word_progress uwp
        WHERE uwp.user_id = u.id AND uwp.status = 'mastered'
      ),
      0
    )::bigint AS words_learned
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  ORDER BY COALESCE(p.created_at, u.created_at) DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_users() TO authenticated;
