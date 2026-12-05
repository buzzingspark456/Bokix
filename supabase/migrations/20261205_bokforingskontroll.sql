-- Nattlig bokföringskontroll (api/cron/company-copy.js) 2026-12-05.
-- bookkeeping_issues(p_since): verifikationer ändrade sedan p_since som inte
-- går jämnt ut, och verifikationsnummer som finns två gånger i samma serie
-- hos samma företag. Larmar till grundarna (bookkeeping_issue).
-- Indexet gör att kontrollen bara läser det som ändrats, inte hela tabellen.
-- Samma säkerhet som hit_rate_limit: bara service_role.

CREATE INDEX IF NOT EXISTS company_records_verifications_updated
  ON public.company_records USING btree (updated_at)
  WHERE kind = 'verifications' AND deleted_at IS NULL;

CREATE OR REPLACE FUNCTION private.amount_or_zero(p text) RETURNS numeric
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  SELECT CASE
    WHEN replace(replace(coalesce(p, ''), ' ', ''), ',', '.') ~ '^-?[0-9]+([.][0-9]+)?$'
      THEN replace(replace(p, ' ', ''), ',', '.')::numeric
    ELSE 0
  END;
$$;

CREATE OR REPLACE FUNCTION public.bookkeeping_issues(p_since timestamptz, p_limit integer DEFAULT 50)
    RETURNS TABLE(company_id uuid, record_id text, issue text, detail text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH changed AS (
    SELECT cr.company_id, cr.id, cr.data
    FROM public.company_records cr
    WHERE cr.kind = 'verifications' AND cr.deleted_at IS NULL AND cr.updated_at >= p_since
      AND coalesce(cr.data->>'status', 'booked') <> 'draft'  -- utkast får vara ojämna
  ),
  sums AS (
    SELECT c.company_id, c.id,
      coalesce(c.data->>'series', '') AS series, coalesce(c.data->>'number', '') AS num, coalesce(c.data->>'date', '') AS d,
      coalesce(sum(private.amount_or_zero(r->>'debet')), 0) AS debet,
      coalesce(sum(private.amount_or_zero(r->>'kredit')), 0) AS kredit
    FROM changed c
    LEFT JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(c.data->'rows') = 'array' THEN c.data->'rows' ELSE '[]'::jsonb END) r ON true
    GROUP BY c.company_id, c.id, c.data
  ),
  unbalanced AS (
    SELECT s.company_id, s.id AS record_id, 'unbalanced'::text AS issue,
      format('%s%s (%s) går inte jämnt ut: debet %s, kredit %s', s.series, s.num, s.d, s.debet, s.kredit) AS detail
    FROM sums s
    WHERE abs(s.debet - s.kredit) > 0.005
  ),
  duplicates AS (
    SELECT cr.company_id, min(cr.id) AS record_id, 'duplicate_number'::text AS issue,
      format('%s%s finns %s gånger', cr.data->>'series', cr.data->>'number', count(*)) AS detail
    FROM public.company_records cr
    WHERE cr.kind = 'verifications' AND cr.deleted_at IS NULL
      AND cr.company_id IN (SELECT DISTINCT company_id FROM changed)
      AND coalesce(cr.data->>'number', '') <> ''
      AND coalesce(cr.data->>'status', 'booked') <> 'draft'
    GROUP BY cr.company_id, cr.data->>'series', cr.data->>'number'
    HAVING count(*) > 1
  )
  SELECT * FROM (SELECT * FROM unbalanced UNION ALL SELECT * FROM duplicates) x
  LIMIT greatest(1, least(coalesce(p_limit, 50), 500));
$$;

REVOKE ALL ON FUNCTION private.amount_or_zero(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bookkeeping_issues(timestamptz, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.amount_or_zero(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.bookkeeping_issues(timestamptz, integer) TO service_role;
