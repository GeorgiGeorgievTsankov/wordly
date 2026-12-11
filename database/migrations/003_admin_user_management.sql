-- ====================================================================
-- WORDLY: Migration 003 - Admin Users Email Confirmation Status & Delete RPC
-- Adds email_confirmed_at to get_admin_users() and introduces
-- delete_admin_user(p_user_id) for safe admin cleanup of spam accounts.
-- ====================================================================

DROP FUNCTION IF EXISTS public.get_admin_users();

CREATE OR REPLACE FUNCTION public.get_admin_users()
RETURNS TABLE (
  id uuid,
  email text,
  email_confirmed_at timestamptz,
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
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: Admin role required';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    u.email::text,
    u.email_confirmed_at,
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

CREATE OR REPLACE FUNCTION public.delete_admin_user(p_user_id uuid)
RETURNS boolean
SECURITY DEFINER
SET search_path = public, pg_temp
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: Admin role required';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'User ID is required';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Не можете да изтриете собствения си акаунт.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user_id) THEN
    RAISE EXCEPTION 'Потребителят не е намерен.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_user_id AND p.role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Не можете да изтриете администраторски акаунт.';
  END IF;

  DELETE FROM auth.sessions WHERE user_id = p_user_id;
  DELETE FROM auth.users WHERE id = p_user_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_admin_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_admin_user(uuid) TO authenticated;
