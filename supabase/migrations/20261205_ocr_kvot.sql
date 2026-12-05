-- Avläsningskvoten (api/ocr-vision.js) 2026-12-05.
-- peek_rate_limit: hur många som räknats i en räknare, utan att räkna upp.
--   Används för "X av 100 använda" och larmet vid 80 % av Visions månadstak.
-- give_back_rate_limit: lämnar tillbaka en räkning när läsningen inte blev
--   av (Visions tak nått eller Google svarade fel), så att kunden inte
--   förlorar en avläsning.
-- Samma säkerhet som hit_rate_limit: bara service_role.

CREATE OR REPLACE FUNCTION public.peek_rate_limit(p_key text) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'private', 'pg_temp'
    AS $$
  SELECT COALESCE((SELECT r.count FROM private.rate_limits r WHERE r.key = p_key AND r.reset_at > now()), 0);
$$;

CREATE OR REPLACE FUNCTION public.give_back_rate_limit(p_key text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'private', 'pg_temp'
    AS $$
  UPDATE private.rate_limits SET count = GREATEST(count - 1, 0) WHERE key = p_key AND reset_at > now();
$$;

REVOKE ALL ON FUNCTION public.peek_rate_limit(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.give_back_rate_limit(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.peek_rate_limit(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.give_back_rate_limit(text) TO service_role;
