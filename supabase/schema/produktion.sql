--
-- PostgreSQL database dump
--

\restrict OPOirVkXxw2efHSGcAjZIbegExTtmwAcu8GrHhvfKe8FJgOGpmdODNzu9Pi5wdz

-- Dumped from database version 17.11
-- Dumped by pg_dump version 17.12

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: private; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA private;


--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: apply_keyed_patch(jsonb, jsonb, jsonb, boolean, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.apply_keyed_patch(p_current jsonb, p_upsert jsonb, p_remove jsonb, p_prepend boolean, p_key text) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  WITH cur AS (
    SELECT elem, ord FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(p_current) = 'array' THEN p_current ELSE '[]'::jsonb END
    ) WITH ORDINALITY AS t(elem, ord)
  ),
  up AS (
    SELECT elem, ord FROM jsonb_array_elements(coalesce(p_upsert, '[]'::jsonb)) WITH ORDINALITY AS t(elem, ord)
  ),
  removed AS (
    SELECT value #>> '{}' AS id FROM jsonb_array_elements(coalesce(p_remove, '[]'::jsonb))
  ),
  kept AS (
    SELECT coalesce(u.elem, c.elem) AS elem, 1 AS grp, c.ord AS ord
    FROM cur c
    LEFT JOIN up u ON u.elem ->> p_key = c.elem ->> p_key
    WHERE NOT EXISTS (SELECT 1 FROM removed r WHERE r.id = c.elem ->> p_key)
  ),
  added AS (
    SELECT u.elem, CASE WHEN p_prepend THEN 0 ELSE 2 END AS grp, u.ord
    FROM up u
    WHERE NOT EXISTS (SELECT 1 FROM cur c WHERE c.elem ->> p_key = u.elem ->> p_key)
  )
  SELECT coalesce(jsonb_agg(elem ORDER BY grp, ord), '[]'::jsonb)
  FROM (SELECT * FROM kept UNION ALL SELECT * FROM added) s;
$$;


--
-- Name: apply_ops_to_tables(uuid, jsonb); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.apply_ops_to_tables(p_user uuid, p_ops jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_kinds text[] := private.record_kinds();
  v_op jsonb;
  v_path text[];
  v_key text;
  v_field text;
  v_c record;
  v_row jsonb;
  v_sub text[];
  v_val jsonb;
  v_top jsonb;
BEGIN
  FOR v_op IN SELECT * FROM jsonb_array_elements(coalesce(p_ops, '[]'::jsonb)) LOOP
    v_path := ARRAY(SELECT jsonb_array_elements_text(v_op -> 'path'));
    IF coalesce(cardinality(v_path), 0) = 0 THEN
      RAISE EXCEPTION 'empty path' USING ERRCODE = '22023';
    END IF;

    -- Personligt (aktivt företag m.m.): i blobben, utanför companies.
    IF v_path[1] IS DISTINCT FROM 'companies' THEN
      SELECT coalesce(state, '{}'::jsonb) INTO v_top FROM public.user_data WHERE user_id = p_user FOR UPDATE;
      v_top := CASE v_op ->> 'op'
        WHEN 'set' THEN jsonb_set(v_top, v_path, coalesce(v_op -> 'value', 'null'::jsonb), true)
        WHEN 'unset' THEN v_top #- v_path
        ELSE NULL END;
      IF v_top IS NULL THEN
        RAISE EXCEPTION 'unsupported op % outside companies', v_op ->> 'op' USING ERRCODE = '22023';
      END IF;
      UPDATE public.user_data SET state = v_top WHERE user_id = p_user;
      CONTINUE;
    END IF;
    IF cardinality(v_path) = 1 THEN
      RAISE EXCEPTION 'whole companies object cannot be set in tables mode' USING ERRCODE = '22023';
    END IF;
    v_key := v_path[2];

    -- Ett helt företag: nytt (alla listor ur värdet) eller borttaget.
    IF cardinality(v_path) = 2 THEN
      IF v_op ->> 'op' = 'set' THEN
        PERFORM private.sync_company(p_user, v_key, v_op -> 'value', NULL);
      ELSIF v_op ->> 'op' = 'unset' THEN
        UPDATE public.companies SET deleted_at = now(), updated_at = now(), version = version + 1
        WHERE owner_user_id = p_user AND legacy_key = v_key AND deleted_at IS NULL;
      ELSE
        RAISE EXCEPTION 'unsupported op % on a whole company', v_op ->> 'op' USING ERRCODE = '22023';
      END IF;
      CONTINUE;
    END IF;

    SELECT * INTO v_c FROM public.companies
    WHERE owner_user_id = p_user AND legacy_key = v_key AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'missing company %', v_key USING ERRCODE = '22023';
    END IF;
    v_field := v_path[3];

    IF v_field = ANY (v_kinds) THEN
      IF cardinality(v_path) > 3 THEN
        RAISE EXCEPTION 'path inside a record is not supported: %', v_path USING ERRCODE = '22023';
      END IF;
      IF v_op ->> 'op' = 'patch' THEN
        PERFORM private.patch_company_records(v_c.id, v_field, v_op -> 'upsert', v_op -> 'remove',
          coalesce((v_op ->> 'prepend')::boolean, false));
        UPDATE public.companies SET list_fields = (SELECT array_agg(DISTINCT k ORDER BY k) FROM unnest(list_fields || v_field) k),
          extra = extra - v_field, updated_at = now()
        WHERE id = v_c.id;
      ELSIF v_op ->> 'op' = 'set' AND jsonb_typeof(v_op -> 'value') = 'array' THEN
        PERFORM private.sync_company_records(v_c.id, v_field, v_op -> 'value');
        UPDATE public.companies SET list_fields = (SELECT array_agg(DISTINCT k ORDER BY k) FROM unnest(list_fields || v_field) k),
          extra = extra - v_field, updated_at = now()
        WHERE id = v_c.id;
      ELSIF v_op ->> 'op' IN ('set', 'unset') THEN
        -- Listan borta, eller ersatt av något som inte är en lista (då sparas
        -- värdet bland övriga fält, som speglingen gör).
        PERFORM private.sync_company_records(v_c.id, v_field, NULL);
        UPDATE public.companies SET list_fields = array_remove(list_fields, v_field),
          extra = CASE WHEN v_op ->> 'op' = 'set' THEN extra || jsonb_build_object(v_field, coalesce(v_op -> 'value', 'null'::jsonb)) ELSE extra - v_field END,
          version = version + 1, updated_at = now()
        WHERE id = v_c.id;
      ELSE
        RAISE EXCEPTION 'unsupported op % on list %', v_op ->> 'op', v_field USING ERRCODE = '22023';
      END IF;
      CONTINUE;
    END IF;

    -- Allt annat (företagsuppgifter, kontoplan, vatPeriods …) ligger på
    -- företagsraden. Byggs ihop, ändras som i blobben och delas upp igen.
    v_row := v_c.extra
      || CASE WHEN v_c.settings IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('company', v_c.settings) END
      || CASE WHEN v_c.accounts IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('accounts', v_c.accounts) END;
    v_sub := v_path[3:cardinality(v_path)];
    IF cardinality(v_sub) > 1 AND jsonb_typeof(v_row #> v_sub[1:cardinality(v_sub) - 1]) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'missing parent %', v_path[1:cardinality(v_path) - 1] USING ERRCODE = '22023';
    END IF;
    v_row := CASE v_op ->> 'op'
      WHEN 'set' THEN jsonb_set(v_row, v_sub, coalesce(v_op -> 'value', 'null'::jsonb), true)
      WHEN 'unset' THEN v_row #- v_sub
      WHEN 'patch' THEN jsonb_set(v_row, v_sub, private.apply_keyed_patch(v_row #> v_sub, v_op -> 'upsert', v_op -> 'remove',
                          coalesce((v_op ->> 'prepend')::boolean, false), 'id'), true)
      WHEN 'patch_by' THEN jsonb_set(v_row, v_sub, private.apply_keyed_patch(v_row #> v_sub, v_op -> 'upsert', v_op -> 'remove',
                          coalesce((v_op ->> 'prepend')::boolean, false), coalesce(v_op ->> 'key', 'id')), true)
      ELSE NULL END;
    IF v_row IS NULL THEN
      RAISE EXCEPTION 'unknown op %', v_op ->> 'op' USING ERRCODE = '22023';
    END IF;
    UPDATE public.companies
    SET settings = v_row -> 'company',
        accounts = v_row -> 'accounts',
        extra = v_row - 'company' - 'accounts',
        legacy_company_id = v_row -> 'company' ->> 'id',
        version = version + 1, updated_at = now()
    WHERE id = v_c.id;
  END LOOP;

  -- Kontots ändringsmarkering: user_data.updated_at (triggern set_updated_at)
  -- är det appens andra flikar och enheter tittar på för att se att något
  -- ändrats. Rör inte state, så skyddet och speglingen körs inte.
  UPDATE public.user_data SET updated_at = now() WHERE user_id = p_user;
END;
$$;


--
-- Name: can_write_user_data(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.can_write_user_data(target_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT
    (SELECT auth.uid()) = target_user_id
    AND (
      public.has_paid_access(target_user_id)
      OR EXISTS (
        SELECT 1 FROM public.company_members cm
        WHERE cm.member_user_id = target_user_id
          AND cm.status = 'active'
          AND public.has_paid_access(cm.owner_user_id)
      )
    );
$$;


--
-- Name: canonical_company(jsonb); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.canonical_company(p_company jsonb) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  SELECT coalesce(jsonb_object_agg(f.key, CASE
      WHEN f.key = ANY (private.record_kinds()) AND jsonb_typeof(f.value) = 'array' THEN (
        SELECT coalesce((
            SELECT jsonb_object_agg(x.id, x.e)
              || jsonb_build_object('__ordning', md5(string_agg(x.id, chr(31) ORDER BY x.ord)))
            FROM (
              SELECT DISTINCT ON (e ->> 'id') e ->> 'id' AS id, e, ord
              FROM jsonb_array_elements(f.value) WITH ORDINALITY AS t(e, ord)
              WHERE jsonb_typeof(e) = 'object' AND coalesce(e ->> 'id', '') <> ''
              ORDER BY e ->> 'id', ord DESC
            ) x
          ), '{}'::jsonb)
          || CASE WHEN s.invalid > 0 THEN jsonb_build_object('__utan_id', s.invalid) ELSE '{}'::jsonb END
          || CASE WHEN s.dupes > 0 THEN jsonb_build_object('__dubbla_id', s.dupes) ELSE '{}'::jsonb END
        FROM (
          SELECT
            count(*) FILTER (WHERE NOT (jsonb_typeof(e) = 'object' AND coalesce(e ->> 'id', '') <> '')) AS invalid,
            count(*) FILTER (WHERE jsonb_typeof(e) = 'object' AND coalesce(e ->> 'id', '') <> '')
              - count(DISTINCT e ->> 'id') FILTER (WHERE jsonb_typeof(e) = 'object' AND coalesce(e ->> 'id', '') <> '') AS dupes
          FROM jsonb_array_elements(f.value) e
        ) s)
      ELSE f.value END), '{}'::jsonb)
  FROM jsonb_each(p_company) f;
$$;


--
-- Name: company_fingerprint_blob(jsonb); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.company_fingerprint_blob(p_company jsonb) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  WITH lists AS (
    SELECT f.key AS kind, f.value AS list
    FROM jsonb_each(p_company) f
    WHERE f.key = ANY (private.record_kinds()) AND jsonb_typeof(f.value) = 'array'
  ),
  elems AS (
    SELECT l.kind, e, ord,
      jsonb_typeof(e) = 'object' AND coalesce(e ->> 'id', '') <> '' AS valid
    FROM lists l, jsonb_array_elements(l.list) WITH ORDINALITY AS t(e, ord)
  ),
  last AS (
    SELECT DISTINCT ON (kind, (e ->> 'id') COLLATE "C") kind, (e ->> 'id') COLLATE "C" AS id, e, ord
    FROM elems WHERE valid
    ORDER BY kind, (e ->> 'id') COLLATE "C", ord DESC
  ),
  per AS (
    SELECT l.kind,
      (SELECT md5(string_agg(x.id || ':' || md5(x.e::text), ',' ORDER BY x.id)) FROM last x WHERE x.kind = l.kind) AS h,
      (SELECT md5(string_agg(x.id, chr(31) ORDER BY x.ord)) FROM last x WHERE x.kind = l.kind) AS o,
      (SELECT count(*) FROM elems y WHERE y.kind = l.kind AND NOT y.valid) AS invalid,
      (SELECT count(*) FROM elems y WHERE y.kind = l.kind AND y.valid) - (SELECT count(*) FROM last x WHERE x.kind = l.kind) AS dupes
    FROM lists l
  )
  SELECT jsonb_build_object(
    'rest', p_company - ARRAY(SELECT kind FROM lists),
    'lists', coalesce((SELECT jsonb_object_agg(kind, jsonb_build_object('h', h, 'o', o, 'invalid', invalid, 'dupes', dupes)) FROM per), '{}'::jsonb)
  );
$$;


--
-- Name: company_fingerprint_tables(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.company_fingerprint_tables(p_company uuid) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  SELECT jsonb_build_object(
    'rest', c.extra
      || CASE WHEN c.settings IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('company', c.settings) END
      || CASE WHEN c.accounts IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('accounts', c.accounts) END,
    'lists', coalesce((
      SELECT jsonb_object_agg(k, jsonb_build_object(
        'h', (SELECT md5(string_agg((r.id COLLATE "C") || ':' || md5(r.data::text), ',' ORDER BY r.id COLLATE "C"))
              FROM public.company_records r WHERE r.company_id = c.id AND r.kind = k AND r.deleted_at IS NULL),
        'o', (SELECT md5(string_agg(r.id, chr(31) ORDER BY r.position, r.id))
              FROM public.company_records r WHERE r.company_id = c.id AND r.kind = k AND r.deleted_at IS NULL),
        'invalid', 0, 'dupes', 0))
      FROM unnest(c.list_fields) k
    ), '{}'::jsonb)
  )
  FROM public.companies c
  WHERE c.id = p_company;
$$;


--
-- Name: company_from_tables(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.company_from_tables(p_company uuid) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  SELECT c.extra
    || CASE WHEN c.settings IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('company', c.settings) END
    || CASE WHEN c.accounts IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('accounts', c.accounts) END
    || coalesce((
      SELECT jsonb_object_agg(k, coalesce((
        SELECT jsonb_object_agg(r.id, r.data)
          || jsonb_build_object('__ordning', md5(string_agg(r.id, chr(31) ORDER BY r.position, r.id)))
        FROM public.company_records r
        WHERE r.company_id = c.id AND r.kind = k AND r.deleted_at IS NULL
      ), '{}'::jsonb))
      FROM unnest(c.list_fields) k
    ), '{}'::jsonb)
  FROM public.companies c
  WHERE c.id = p_company;
$$;


--
-- Name: company_payload(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.company_payload(p_company uuid) RETURNS json
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  SELECT json_build_object(
    'id', c.id,
    'version', c.version,
    'extra', c.extra,
    'has_settings', c.settings IS NOT NULL,
    'settings', c.settings,
    'has_accounts', c.accounts IS NOT NULL,
    'accounts', c.accounts,
    'list_fields', c.list_fields,
    'lists', (
      SELECT json_object_agg(g.kind, g.data) FROM (
        SELECT r.kind, json_agg(r.data ORDER BY r.position, r.id) AS data
        FROM public.company_records r
        WHERE r.company_id = c.id AND r.deleted_at IS NULL AND r.kind = ANY (c.list_fields)
        GROUP BY r.kind
      ) g),
    'versions', (
      SELECT json_object_agg(g.kind, g.v) FROM (
        SELECT r.kind, json_agg(r.version ORDER BY r.position, r.id) AS v
        FROM public.company_records r
        WHERE r.company_id = c.id AND r.deleted_at IS NULL AND r.kind = ANY (c.list_fields)
        GROUP BY r.kind
      ) g)
  )
  FROM public.companies c
  WHERE c.id = p_company;
$$;


--
-- Name: company_payload(uuid, text[]); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.company_payload(p_company uuid, p_kinds text[]) RETURNS json
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  SELECT json_build_object(
    'id', c.id,
    'version', c.version,
    'updated_at', c.updated_at,
    'extra', c.extra,
    'has_settings', c.settings IS NOT NULL,
    'settings', c.settings,
    'has_accounts', c.accounts IS NOT NULL,
    'accounts', c.accounts,
    'list_fields', CASE WHEN p_kinds IS NULL THEN c.list_fields
                        ELSE ARRAY(SELECT k FROM unnest(c.list_fields) k WHERE k = ANY (p_kinds)) END,
    'all_list_fields', c.list_fields,
    'lists', (
      SELECT json_object_agg(g.kind, g.data) FROM (
        SELECT r.kind, json_agg(r.data ORDER BY r.position, r.id) AS data
        FROM public.company_records r
        WHERE r.company_id = c.id AND r.deleted_at IS NULL AND r.kind = ANY (c.list_fields)
          AND (p_kinds IS NULL OR r.kind = ANY (p_kinds))
        GROUP BY r.kind
      ) g),
    'versions', (
      SELECT json_object_agg(g.kind, g.v) FROM (
        SELECT r.kind, json_agg(r.version ORDER BY r.position, r.id) AS v
        FROM public.company_records r
        WHERE r.company_id = c.id AND r.deleted_at IS NULL AND r.kind = ANY (c.list_fields)
          AND (p_kinds IS NULL OR r.kind = ANY (p_kinds))
        GROUP BY r.kind
      ) g)
  )
  FROM public.companies c
  WHERE c.id = p_company;
$$;


--
-- Name: count_open_invites(uuid, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.count_open_invites(target_owner uuid, target_company text) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT count(*) FROM public.company_members cm
  WHERE cm.owner_user_id = target_owner
    AND cm.company_id = target_company
    AND cm.status IN ('pending', 'active');
$$;


--
-- Name: count_open_seats(uuid, text, boolean); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.count_open_seats(target_owner uuid, target_company text, accountant boolean) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT count(*) FROM public.company_members cm
  WHERE cm.owner_user_id = target_owner
    AND cm.company_id = target_company
    AND cm.status IN ('pending', 'active')
    AND cm.is_accountant = accountant;
$$;


--
-- Name: fiscal_year_locked_just_now(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.fiscal_year_locked_just_now(p_company uuid) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.companies c,
         jsonb_each(CASE WHEN jsonb_typeof(c.settings -> 'lockedFiscalYears') = 'object' THEN c.settings -> 'lockedFiscalYears' ELSE '{}'::jsonb END) AS l(key, lock)
    WHERE c.id = p_company
      AND jsonb_typeof(l.lock) = 'object'
      AND coalesce(l.lock ->> 'lockedAt', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}'
      AND (l.lock ->> 'lockedAt')::timestamptz BETWEEN now() - interval '30 minutes' AND now() + interval '30 minutes'
  );
$$;


--
-- Name: guard_company_connections(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.guard_company_connections() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
BEGIN
  -- Serverns egna kopplingsfunktioner (punkt 4).
  IF current_setting('bokix.connection_write', true) = NEW.owner_user_id::text THEN
    RETURN NEW;
  END IF;
  IF private.storage_mode(NEW.owner_user_id) IS DISTINCT FROM 'tables_only' THEN
    RETURN NEW;
  END IF;
  NEW.settings := private.pin_connections(NEW.settings, CASE WHEN TG_OP = 'UPDATE' THEN OLD.settings END);
  RETURN NEW;
END;
$$;


--
-- Name: guard_company_members(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.guard_company_members() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.status := 'pending';
    NEW.member_user_id := NULL;
    NEW.redeemed_at := NULL;
    NEW.revoked_at := NULL;
    NEW.invite_token := gen_random_uuid();
    NEW.expires_at := now() + interval '7 days';
    RETURN NEW;
  END IF;

  IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id
     OR NEW.company_id IS DISTINCT FROM OLD.company_id
     OR NEW.invited_email IS DISTINCT FROM OLD.invited_email
     OR NEW.invite_token IS DISTINCT FROM OLD.invite_token
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR NEW.is_accountant IS DISTINCT FROM OLD.is_accountant THEN
    RAISE EXCEPTION 'Den här ändringen av medlemskapet är inte tillåten.' USING ERRCODE = '42501';
  END IF;

  IF OLD.owner_user_id = auth.uid() THEN
    IF NEW.member_user_id IS DISTINCT FROM OLD.member_user_id
       OR NEW.redeemed_at IS DISTINCT FROM OLD.redeemed_at
       OR (NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'revoked') THEN
      RAISE EXCEPTION 'Den här ändringen av medlemskapet är inte tillåten.' USING ERRCODE = '42501';
    END IF;
    IF NEW.status = 'revoked' AND OLD.status <> 'revoked' THEN
      NEW.revoked_at := now();
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status <> 'pending'
     OR NEW.status <> 'active'
     OR NEW.member_user_id IS DISTINCT FROM auth.uid()
     OR NEW.role IS DISTINCT FROM OLD.role
     OR NEW.page_access IS DISTINCT FROM OLD.page_access
     OR NEW.revoked_at IS DISTINCT FROM OLD.revoked_at THEN
    RAISE EXCEPTION 'Den här ändringen av medlemskapet är inte tillåten.' USING ERRCODE = '42501';
  END IF;
  NEW.redeemed_at := now();
  RETURN NEW;
END;
$$;


--
-- Name: guard_stripe_ledger_event(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.guard_stripe_ledger_event() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN NEW;
  END IF;

  IF NEW.stripe_balance_transaction_id IS DISTINCT FROM OLD.stripe_balance_transaction_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.company_id IS DISTINCT FROM OLD.company_id
     OR NEW.stripe_account_id IS DISTINCT FROM OLD.stripe_account_id
     OR NEW.type IS DISTINCT FROM OLD.type
     OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.fee IS DISTINCT FROM OLD.fee
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.description IS DISTINCT FROM OLD.description
     OR NEW.source_id IS DISTINCT FROM OLD.source_id
     OR NEW.created_at_stripe IS DISTINCT FROM OLD.created_at_stripe
     OR NEW.matched_invoice_id IS DISTINCT FROM OLD.matched_invoice_id
     OR NEW.platform_fee_amount IS DISTINCT FROM OLD.platform_fee_amount
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Stripe-händelsen får inte ändras.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_stripe_payment_event(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.guard_stripe_payment_event() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN NEW;
  END IF;

  IF NEW.stripe_event_id IS DISTINCT FROM OLD.stripe_event_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.company_id IS DISTINCT FROM OLD.company_id
     OR NEW.invoice_id IS DISTINCT FROM OLD.invoice_id
     OR NEW.amount_total IS DISTINCT FROM OLD.amount_total
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.paid_at IS DISTINCT FROM OLD.paid_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Betalningshändelsen får inte ändras.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_tables_only(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.guard_tables_only() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
BEGIN
  IF private.storage_mode(NEW.user_id) = 'tables_only'
     AND (NEW.state -> 'companies') IS DISTINCT FROM (OLD.state -> 'companies')
     AND current_setting('bokix.rebuild_blob', true) IS DISTINCT FROM NEW.user_id::text THEN
    RAISE EXCEPTION 'Kontot sparar sina företag i tabellerna. Ladda om sidan.' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_user_data_connections(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.guard_user_data_connections() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  company_key text;
  company_val jsonb;
  old_company jsonb;
  field text;
  protected_fields text[] := ARRAY['stripeAccountId', 'zettleAccessToken', 'zettleRefreshToken', 'zettleTokenExpiresAt'];
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN NEW;
  END IF;
  IF NEW.state IS NULL OR jsonb_typeof(NEW.state -> 'companies') IS DISTINCT FROM 'object' THEN
    RETURN NEW;
  END IF;

  FOR company_key, company_val IN SELECT key, value FROM jsonb_each(NEW.state -> 'companies') LOOP
    IF jsonb_typeof(company_val -> 'company') IS DISTINCT FROM 'object' THEN
      CONTINUE;
    END IF;
    old_company := CASE WHEN TG_OP = 'UPDATE' THEN OLD.state -> 'companies' -> company_key -> 'company' END;
    FOREACH field IN ARRAY protected_fields LOOP
      IF coalesce(company_val -> 'company' ->> field, '') <> ''
         AND (company_val -> 'company' -> field) IS DISTINCT FROM (old_company -> field) THEN
        IF old_company ? field THEN
          NEW.state := jsonb_set(NEW.state, ARRAY['companies', company_key, 'company', field], old_company -> field);
        ELSE
          NEW.state := NEW.state #- ARRAY['companies', company_key, 'company', field];
        END IF;
      END IF;
    END LOOP;
  END LOOP;
  RETURN NEW;
END;
$$;


--
-- Name: guard_verification_records(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.guard_verification_records() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_reason text;
  v_src text := coalesce(NEW.data ->> 'source', '');
  v_exempt boolean;
BEGIN
  -- Befintlig verifikation som inte får ändras: bokförd (ej SIE-import), och
  -- sedan 2026-11-28 även en SIE-importerad verifikation i ett låst år.
  IF TG_OP = 'UPDATE' AND OLD.deleted_at IS NULL AND (
       private.verification_is_protected(OLD.data)
       OR (private.verification_is_booked(OLD.data) AND private.in_locked_fiscal_year(OLD.company_id, OLD.data ->> 'date'))
     ) THEN
    IF NEW.deleted_at IS NOT NULL THEN
      v_reason := 'remove';
    ELSIF (NEW.data -> 'rows') IS DISTINCT FROM (OLD.data -> 'rows')
       OR (NEW.data ->> 'date') IS DISTINCT FROM (OLD.data ->> 'date')
       OR (NEW.data ->> 'series') IS DISTINCT FROM (OLD.data ->> 'series')
       OR (NEW.data ->> 'number') IS DISTINCT FROM (OLD.data ->> 'number')
       OR coalesce(NEW.data ->> 'status', 'booked') IS DISTINCT FROM coalesce(OLD.data ->> 'status', 'booked')
       -- En verifikation blir inte SIE-import i efterhand (då släppte skyddet).
       OR (v_src LIKE 'sie_import%' AND coalesce(OLD.data ->> 'source', '') NOT LIKE 'sie_import%') THEN
      v_reason := 'change';
    END IF;
    IF v_reason IS NOT NULL THEN
      INSERT INTO public.system_events (kind, detail)
      VALUES ('verif_guard', left(format('%s company=%s id=%s', v_reason, OLD.company_id, OLD.id), 500));
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  -- Ny bokförd verifikation (även SIE-import), ett utkast som bokförs eller
  -- en verifikation som flyttas, med datum i ett låst år. Undantag:
  --   - bokslutet och omföringen till nästa år, och en SIE-import, när ett år
  --     låstes alldeles nyss (de sparas tillsammans med låset);
  --   - resultatfördelningen i handels- och kommanditbolag, som bokas efter
  --     låset men bara en gång per år (samma sourceId).
  -- Utdelning, återbäring och flytt av resultat stoppas redan i appen för
  -- låsta år och har inget undantag här.
  IF NEW.deleted_at IS NULL
     AND private.verification_is_booked(NEW.data)
     -- INSERT ... ON CONFLICT kör insert-triggern även när raden redan finns;
     -- då avgör uppdateringen (ovan).
     AND (TG_OP = 'UPDATE' OR NOT EXISTS (
       SELECT 1 FROM public.company_records r
       WHERE r.company_id = NEW.company_id AND r.kind = NEW.kind AND r.id = NEW.id AND r.deleted_at IS NULL))
     AND (TG_OP = 'INSERT' OR OLD.deleted_at IS NOT NULL OR NOT private.verification_is_booked(OLD.data)
          OR (NEW.data ->> 'date') IS DISTINCT FROM (OLD.data ->> 'date'))
     AND private.in_locked_fiscal_year(NEW.company_id, NEW.data ->> 'date') THEN
    v_exempt := ((v_src IN ('year_end_close', 'year_open_transfer') OR v_src LIKE 'sie_import%')
                 AND private.fiscal_year_locked_just_now(NEW.company_id))
             OR (v_src = 'partner_allocation' AND coalesce(NEW.data ->> 'sourceId', '') <> '' AND NOT EXISTS (
                   SELECT 1 FROM public.company_records r
                   WHERE r.company_id = NEW.company_id AND r.kind = NEW.kind AND r.deleted_at IS NULL
                     AND r.id <> NEW.id AND r.data ->> 'sourceId' = NEW.data ->> 'sourceId'));
    IF NOT v_exempt THEN
      INSERT INTO public.system_events (kind, detail)
      VALUES ('verif_guard', left(format('locked_year company=%s id=%s date=%s source=%s', NEW.company_id, NEW.id, NEW.data ->> 'date', v_src), 500));
      IF TG_OP = 'INSERT' THEN RETURN NULL; END IF;
      RETURN OLD;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_zettle_ledger_event(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.guard_zettle_ledger_event() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN NEW;
  END IF;

  IF NEW.zettle_purchase_uuid IS DISTINCT FROM OLD.zettle_purchase_uuid
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.company_id IS DISTINCT FROM OLD.company_id
     OR NEW.purchase_number IS DISTINCT FROM OLD.purchase_number
     OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.vat_amount IS DISTINCT FROM OLD.vat_amount
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.is_refund IS DISTINCT FROM OLD.is_refund
     OR NEW.payment_type IS DISTINCT FROM OLD.payment_type
     OR NEW.created_at_zettle IS DISTINCT FROM OLD.created_at_zettle
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Zettle-händelsen får inte ändras.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: in_locked_fiscal_year(uuid, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.in_locked_fiscal_year(p_company uuid, p_date text) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  SELECT coalesce(p_date, '') <> '' AND EXISTS (
    SELECT 1
    FROM public.companies c,
         jsonb_each(CASE WHEN jsonb_typeof(c.settings -> 'lockedFiscalYears') = 'object' THEN c.settings -> 'lockedFiscalYears' ELSE '{}'::jsonb END) AS l(key, lock)
    WHERE c.id = p_company
      AND l.lock IS NOT NULL AND l.lock <> 'null'::jsonb AND l.lock <> 'false'::jsonb
      AND CASE
        WHEN jsonb_typeof(l.lock) = 'object' AND coalesce(l.lock ->> 'start', '') <> '' AND coalesce(l.lock ->> 'end', '') <> ''
          THEN left(p_date, 10) BETWEEN l.lock ->> 'start' AND l.lock ->> 'end'
        ELSE p_date LIKE l.key || '%'
      END
  );
$$;


--
-- Name: in_tables_mode(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.in_tables_mode(p_user uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  SELECT private.storage_mode(p_user) IN ('tables', 'tables_only');
$$;


--
-- Name: invite_limit(uuid, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.invite_limit(target_owner uuid, target_company text) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT CASE
    WHEN s.plan LIKE 'solo\_%' AND s.created_at >= '2026-11-22T00:00:00Z'::timestamptz THEN 1
    ELSE 2
  END
  FROM (
    SELECT NULL::text AS plan, NULL::timestamptz AS created_at, 2 AS ord
    UNION ALL
    SELECT sub.plan, sub.created_at, CASE WHEN sub.company_id = target_company THEN 0 ELSE 1 END
    FROM public.subscriptions sub
    WHERE sub.user_id = target_owner AND sub.company_id IN (target_company, '')
  ) s
  ORDER BY s.ord
  LIMIT 1;
$$;


--
-- Name: keep_company_id(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.keep_company_id() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if coalesce(old.settings ->> 'id', '') <> ''
     and new.settings is not null
     and coalesce(new.settings ->> 'id', '') = '' then
    new.settings := jsonb_set(new.settings, '{id}', old.settings -> 'id');
    new.legacy_company_id := old.legacy_company_id;
  end if;
  return new;
end;
$$;


--
-- Name: keep_user_data_before_shrink(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.keep_user_data_before_shrink() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  -- Samma mått på båda (text), pg_column_size jämför komprimerat mot okomprimerat.
  v_old integer := coalesce(octet_length(OLD.state::text), 0);
  v_new integer := CASE WHEN TG_OP = 'DELETE' THEN 0 ELSE coalesce(octet_length(NEW.state::text), 0) END;
BEGIN
  -- Små konton (nya, tomma) och skrivningar som inte krymper mycket: inget.
  IF v_old < 20000 OR v_new >= v_old * 0.7 THEN
    RETURN NULL;
  END IF;
  -- Kontot måste finnas kvar i auth.users (annars bryter främmande nyckeln
  -- en radering av användaren).
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = OLD.user_id) THEN
    RETURN NULL;
  END IF;
  -- Högst en kopia var femte minut per konto, så att en loop inte fyller databasen.
  IF EXISTS (
    SELECT 1 FROM public.user_data_history
    WHERE user_id = OLD.user_id AND created_at > now() - interval '5 minutes'
  ) THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.user_data_history (user_id, state, reason, old_bytes, new_bytes)
  VALUES (OLD.user_id, OLD.state, CASE WHEN TG_OP = 'DELETE' THEN 'raderad' ELSE 'krympte' END, v_old, v_new);

  DELETE FROM public.user_data_history
  WHERE user_id = OLD.user_id AND created_at < now() - interval '30 days';
  RETURN NULL;
END;
$$;


--
-- Name: member_page_level(jsonb, text, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.member_page_level(p_access jsonb, p_page text, p_role text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  SELECT CASE
    WHEN p_access IS NULL OR jsonb_typeof(p_access) <> 'object'
         OR coalesce(p_access ->> p_page, '') NOT IN ('none', 'view', 'edit')
      THEN CASE WHEN p_role = 'editor' THEN 'edit' ELSE 'view' END
    WHEN p_access ->> p_page = 'edit' AND p_role IS DISTINCT FROM 'editor' THEN 'view'
    ELSE p_access ->> p_page
  END;
$$;


--
-- Name: mfa_ok(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.mfa_ok() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT coalesce((auth.jwt() ->> 'aal') = 'aal2', false)
    OR NOT EXISTS (
      SELECT 1 FROM auth.mfa_factors f
      WHERE f.user_id = auth.uid() AND f.status = 'verified'
    );
$$;


--
-- Name: new_owner_tables_mode(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.new_owner_tables_mode() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
BEGIN
  IF NEW.owner_user_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.user_data WHERE user_id = NEW.owner_user_id) THEN
    INSERT INTO public.storage_modes (user_id, mode, note)
    VALUES (NEW.owner_user_id, 'tables', 'Nytt konto, tabelläge från början (2026-11-06)')
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- Läget får aldrig stoppa att företaget sparas: utan rad är kontot 'blob'
  -- som förut, och det går att rätta i efterhand.
  RETURN NULL;
END;
$$;


--
-- Name: owner_has_company(uuid, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.owner_has_company(target_owner uuid, target_company text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_data u, jsonb_each(coalesce(u.state -> 'companies', '{}'::jsonb)) e
    WHERE u.user_id = target_owner
      AND jsonb_typeof(u.state -> 'companies') = 'object'
      AND (e.key = target_company OR e.value -> 'company' ->> 'id' = target_company)
  ) OR EXISTS (
    SELECT 1
    FROM public.companies c
    WHERE c.owner_user_id = target_owner
      AND c.deleted_at IS NULL
      AND (c.legacy_key = target_company OR c.legacy_company_id = target_company)
  );
$$;


--
-- Name: patch_company_records(uuid, text, jsonb, jsonb, boolean); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.patch_company_records(p_company uuid, p_kind text, p_upsert jsonb, p_remove jsonb, p_prepend boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  -- Bara poster som finns (aktiva) kan tas bort; ordningen spelar roll, så
  -- listan tas fram innan något skrivs.
  v_remove text[] := ARRAY(
    SELECT r.id FROM public.company_records r
    WHERE r.company_id = p_company AND r.kind = p_kind AND r.deleted_at IS NULL
      AND r.id IN (
        SELECT value #>> '{}' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_remove) = 'array' THEN p_remove ELSE '[]'::jsonb END)
      )
  );
BEGIN
  -- Platsen i listan, som i apply_keyed_patch: en post som finns behåller sin
  -- plats; nya läggs sist (max+1 …) eller, med p_prepend, först (… min-1) i
  -- den ordning de står i p_upsert.
  WITH u AS (
    SELECT DISTINCT ON (e ->> 'id') e ->> 'id' AS id, e, ord
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_upsert) = 'array' THEN p_upsert ELSE '[]'::jsonb END) WITH ORDINALITY AS t(e, ord)
    WHERE jsonb_typeof(e) = 'object' AND coalesce(e ->> 'id', '') <> ''
    ORDER BY e ->> 'id', ord DESC
  ),
  act AS (
    SELECT r.id, r.position FROM public.company_records r
    WHERE r.company_id = p_company AND r.kind = p_kind AND r.deleted_at IS NULL
  ),
  bounds AS (
    SELECT coalesce(max(position), 0) AS mx, coalesce(min(position), 1) AS mn FROM act
  ),
  fresh AS (
    SELECT u.id, row_number() OVER (ORDER BY u.ord) AS rn, count(*) OVER () AS cnt
    FROM u WHERE NOT EXISTS (SELECT 1 FROM act WHERE act.id = u.id)
  )
  INSERT INTO public.company_records AS r (company_id, kind, id, data, record_date, position)
  SELECT p_company, p_kind, u.id, u.e, u.e ->> 'date',
    CASE WHEN act.id IS NOT NULL THEN act.position
         WHEN p_prepend THEN b.mn - f.cnt + f.rn - 1
         ELSE b.mx + f.rn END
  FROM u
  LEFT JOIN act ON act.id = u.id
  LEFT JOIN fresh f ON f.id = u.id
  CROSS JOIN bounds b
  WHERE NOT (u.id = ANY (v_remove))
  ON CONFLICT (company_id, kind, id) DO UPDATE
    SET data = EXCLUDED.data, record_date = EXCLUDED.record_date, position = EXCLUDED.position,
        version = r.version + CASE WHEN r.data IS DISTINCT FROM EXCLUDED.data OR r.deleted_at IS NOT NULL THEN 1 ELSE 0 END,
        deleted_at = NULL, updated_at = now()
    WHERE r.data IS DISTINCT FROM EXCLUDED.data OR r.deleted_at IS NOT NULL OR r.position IS DISTINCT FROM EXCLUDED.position;

  IF cardinality(v_remove) > 0 THEN
    UPDATE public.company_records r
    SET deleted_at = now(), updated_at = now(), version = r.version + 1
    WHERE r.company_id = p_company AND r.kind = p_kind AND r.id = ANY (v_remove) AND r.deleted_at IS NULL;
  END IF;
END;
$$;


--
-- Name: pin_connections(jsonb, jsonb); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.pin_connections(p_new jsonb, p_old jsonb) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO ''
    AS $$
DECLARE
  v_out jsonb := p_new;
  v_field text;
BEGIN
  IF jsonb_typeof(p_new) IS DISTINCT FROM 'object' THEN
    RETURN p_new;
  END IF;
  FOREACH v_field IN ARRAY ARRAY['stripeAccountId', 'zettleAccessToken', 'zettleRefreshToken', 'zettleTokenExpiresAt'] LOOP
    IF coalesce(p_new ->> v_field, '') <> ''
       AND (p_new -> v_field) IS DISTINCT FROM (p_old -> v_field) THEN
      IF jsonb_typeof(p_old) = 'object' AND p_old ? v_field THEN
        v_out := jsonb_set(v_out, ARRAY[v_field], p_old -> v_field);
      ELSE
        v_out := v_out - v_field;
      END IF;
    END IF;
  END LOOP;
  RETURN v_out;
END;
$$;


--
-- Name: protect_uf_flag(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.protect_uf_flag() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF (NEW.raw_user_meta_data ->> 'uf') = 'true' THEN
      NEW.raw_app_meta_data := coalesce(NEW.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('uf', true);
    END IF;
  ELSIF (OLD.raw_app_meta_data ->> 'uf') = 'true' AND (NEW.raw_app_meta_data ->> 'uf') IS DISTINCT FROM 'true' THEN
    NEW.raw_app_meta_data := coalesce(NEW.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('uf', true);
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: record_kinds(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.record_kinds() RETURNS text[]
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  SELECT ARRAY[
    'verifications', 'invoices', 'quotes', 'expenses', 'supplierInvoices', 'contacts',
    'articles', 'projects', 'timeEntries', 'timeReportStatuses', 'billableTimeEntries',
    'recurringTemplates', 'verificationTemplates', 'reviewHistory',
    'employees', 'payrollRuns', 'agiReports',
    'bankTransactions', 'stripeLedgerEvents', 'zettleLedgerEvents'
  ]::text[];
$$;


--
-- Name: refresh_company_row(uuid, text, jsonb); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.refresh_company_row(p_user uuid, p_key text, p_new jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_kinds text[] := private.record_kinds();
  v_lists text[];
  v_extra jsonb;
  v_id uuid;
BEGIN
  SELECT
    coalesce(array_agg(key ORDER BY key) FILTER (WHERE key = ANY (v_kinds) AND jsonb_typeof(value) = 'array'), '{}'::text[]),
    coalesce(jsonb_object_agg(key, value) FILTER (WHERE key NOT IN ('company', 'accounts')
      AND NOT (key = ANY (v_kinds) AND jsonb_typeof(value) = 'array')), '{}'::jsonb)
  INTO v_lists, v_extra
  FROM jsonb_each(p_new);

  INSERT INTO public.companies AS c (owner_user_id, legacy_key, legacy_company_id, settings, accounts, extra, list_fields)
  VALUES (p_user, p_key, p_new -> 'company' ->> 'id', p_new -> 'company', p_new -> 'accounts', v_extra, v_lists)
  ON CONFLICT (owner_user_id, legacy_key) DO UPDATE
    SET legacy_company_id = EXCLUDED.legacy_company_id, settings = EXCLUDED.settings,
        accounts = EXCLUDED.accounts, extra = EXCLUDED.extra, list_fields = EXCLUDED.list_fields,
        version = c.version + 1, deleted_at = NULL, updated_at = now()
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;


--
-- Name: storage_mode(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.storage_mode(p_user uuid) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $_$
DECLARE
  v_mode text;
BEGIN
  IF to_regclass('public.storage_modes') IS NULL THEN
    RETURN 'blob';
  END IF;
  EXECUTE 'SELECT mode FROM public.storage_modes WHERE user_id = $1' INTO v_mode USING p_user;
  RETURN coalesce(v_mode, 'blob');
END;
$_$;


--
-- Name: stored_member_role(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.stored_member_role(target_id uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT cm.role FROM public.company_members cm WHERE cm.id = target_id;
$$;


--
-- Name: sync_companies(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.sync_companies() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_hint jsonb;
BEGIN
  -- Konto som bara sparar i tabellerna: blobben är ingen källa längre.
  IF private.storage_mode(NEW.user_id) = 'tables_only' THEN
    RETURN NULL;
  END IF;
  BEGIN
    v_hint := nullif(current_setting('bokix.delta_ops', true), '')::jsonb;
    IF v_hint IS NOT NULL THEN
      PERFORM set_config('bokix.delta_ops', '', true);
    END IF;

    IF TG_OP = 'UPDATE' AND v_hint IS NOT NULL
       AND v_hint ->> 'user' = NEW.user_id::text AND jsonb_typeof(v_hint -> 'ops') = 'array' THEN
      PERFORM private.sync_companies_from_ops(NEW.user_id, v_hint -> 'ops', NEW.state, OLD.state);
    ELSE
      PERFORM private.sync_companies_by_compare(NEW.user_id, NEW.state,
        CASE WHEN TG_OP = 'UPDATE' THEN OLD.state END, NULL);
    END IF;

    DELETE FROM public.companies
    WHERE owner_user_id = NEW.user_id AND deleted_at < now() - interval '30 days';
  EXCEPTION WHEN OTHERS THEN
    IF private.in_tables_mode(NEW.user_id) THEN
      RAISE;
    END IF;
    BEGIN
      INSERT INTO public.system_events (kind, detail)
      VALUES ('company_sync_failed', format('user_data %s: %s (%s)', NEW.user_id, SQLERRM, SQLSTATE));
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END;
  RETURN NULL;
END;
$$;


--
-- Name: sync_companies_by_compare(uuid, jsonb, jsonb, text[]); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.sync_companies_by_compare(p_user uuid, p_new_state jsonb, p_old_state jsonb, p_keys text[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_new jsonb := CASE WHEN jsonb_typeof(p_new_state -> 'companies') = 'object' THEN p_new_state -> 'companies' ELSE '{}'::jsonb END;
  v_old jsonb := CASE WHEN jsonb_typeof(p_old_state -> 'companies') = 'object' THEN p_old_state -> 'companies' ELSE '{}'::jsonb END;
  r record;
BEGIN
  FOR r IN
    SELECT coalesce(n.key, o.key) AS key, n.value AS nv, o.value AS ov
    FROM jsonb_each(v_new) n
    FULL JOIN jsonb_each(v_old) o ON o.key = n.key
    WHERE n.value IS DISTINCT FROM o.value
      AND (p_keys IS NULL OR coalesce(n.key, o.key) = ANY (p_keys))
  LOOP
    IF jsonb_typeof(r.nv) = 'object' AND r.nv ? '__shared' THEN
      CONTINUE;
    END IF;
    PERFORM private.sync_company(p_user, r.key, r.nv, r.ov);
  END LOOP;
END;
$$;


--
-- Name: sync_companies_from_ops(uuid, jsonb, jsonb, jsonb); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.sync_companies_from_ops(p_user uuid, p_ops jsonb, p_new_state jsonb, p_old_state jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_kinds text[] := private.record_kinds();
  v_op jsonb;
  v_path text[];
  v_key text;
  v_field text;
  v_id uuid;
  v_lists text[];
  v_compare text[] := '{}'::text[];
  v_refresh text[] := '{}'::text[];
  v_touched uuid[] := '{}'::uuid[];
BEGIN
  FOR v_op IN SELECT * FROM jsonb_array_elements(p_ops) LOOP
    v_path := ARRAY(SELECT jsonb_array_elements_text(v_op -> 'path'));
    IF v_path[1] IS DISTINCT FROM 'companies' THEN
      CONTINUE; -- aktivt företag m.m. speglas inte
    END IF;
    IF cardinality(v_path) = 1 THEN
      PERFORM private.sync_companies_by_compare(p_user, p_new_state, p_old_state, NULL);
      RETURN;
    END IF;
    v_key := v_path[2];
    IF cardinality(v_path) = 2 OR v_key = ANY (v_compare) THEN
      v_compare := array_append(v_compare, v_key);
      CONTINUE;
    END IF;
    SELECT id, list_fields INTO v_id, v_lists
    FROM public.companies WHERE owner_user_id = p_user AND legacy_key = v_key AND deleted_at IS NULL;
    IF v_id IS NULL THEN
      v_compare := array_append(v_compare, v_key);
      CONTINUE;
    END IF;
    v_field := v_path[3];

    IF v_field = ANY (v_kinds) THEN
      IF cardinality(v_path) > 3 THEN
        v_compare := array_append(v_compare, v_key);
      ELSIF v_op ->> 'op' = 'patch' THEN
        PERFORM private.patch_company_records(v_id, v_field, v_op -> 'upsert', v_op -> 'remove',
          coalesce((v_op ->> 'prepend')::boolean, false));
        v_touched := array_append(v_touched, v_id);
        IF NOT (v_field = ANY (v_lists)) THEN
          v_refresh := array_append(v_refresh, v_key);
        END IF;
      ELSIF v_op ->> 'op' = 'set' AND jsonb_typeof(v_op -> 'value') = 'array' THEN
        PERFORM private.sync_company_records(v_id, v_field, v_op -> 'value');
        v_touched := array_append(v_touched, v_id);
        IF NOT (v_field = ANY (v_lists)) THEN
          v_refresh := array_append(v_refresh, v_key);
        END IF;
      ELSIF v_op ->> 'op' IN ('set', 'unset') THEN
        PERFORM private.sync_company_records(v_id, v_field, NULL);
        v_touched := array_append(v_touched, v_id);
        v_refresh := array_append(v_refresh, v_key);
      ELSE
        v_compare := array_append(v_compare, v_key);
      END IF;
    ELSE
      -- Företagsuppgifter, kontoplanen, vatPeriods …: företagsraden.
      v_refresh := array_append(v_refresh, v_key);
    END IF;
  END LOOP;

  FOR v_key IN SELECT DISTINCT k FROM unnest(v_refresh) k WHERE NOT (k = ANY (v_compare)) LOOP
    IF jsonb_typeof(p_new_state -> 'companies' -> v_key) = 'object'
       AND NOT (p_new_state -> 'companies' -> v_key ? '__shared') THEN
      PERFORM private.refresh_company_row(p_user, v_key, p_new_state -> 'companies' -> v_key);
    ELSE
      v_compare := array_append(v_compare, v_key);
    END IF;
  END LOOP;

  IF cardinality(v_compare) > 0 THEN
    PERFORM private.sync_companies_by_compare(p_user, p_new_state, p_old_state, v_compare);
  END IF;

  DELETE FROM public.company_records
  WHERE company_id = ANY (v_touched) AND deleted_at < now() - interval '30 days';
END;
$$;


--
-- Name: sync_company(uuid, text, jsonb, jsonb); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.sync_company(p_user uuid, p_key text, p_new jsonb, p_old jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_kinds text[] := private.record_kinds();
  v_id uuid;
  v_deleted timestamptz;
  v_full boolean;
  v_changed_kinds text[];
  v_row_changed boolean;
  v_kind text;
BEGIN
  IF p_new IS NULL OR jsonb_typeof(p_new) <> 'object' THEN
    UPDATE public.companies SET deleted_at = now(), updated_at = now()
    WHERE owner_user_id = p_user AND legacy_key = p_key AND deleted_at IS NULL;
    RETURN;
  END IF;

  SELECT id, deleted_at INTO v_id, v_deleted
  FROM public.companies WHERE owner_user_id = p_user AND legacy_key = p_key;
  -- Nytt här, borttaget förut eller ingen förra version: spegla allt.
  v_full := v_id IS NULL OR v_deleted IS NOT NULL OR p_old IS NULL OR jsonb_typeof(p_old) <> 'object';

  -- Vilka fält har ändrats? Företaget gås igenom en gång. En lista som bara
  -- bytt innehåll rör inte företagsraden; allt annat gör det, också en lista
  -- som dykt upp, försvunnit eller bytt typ (list_fields/extra).
  SELECT
    coalesce(array_agg(f.key) FILTER (WHERE f.key = ANY (v_kinds)), '{}'::text[]),
    coalesce(bool_or(NOT (f.key = ANY (v_kinds))
      OR f.nv IS NULL OR f.ov IS NULL
      OR jsonb_typeof(f.nv) <> 'array' OR jsonb_typeof(f.ov) <> 'array'), false)
  INTO v_changed_kinds, v_row_changed
  FROM (
    SELECT coalesce(n.key, o.key) AS key, n.value AS nv, o.value AS ov
    FROM jsonb_each(p_new) n
    FULL JOIN jsonb_each(CASE WHEN v_full THEN '{}'::jsonb ELSE p_old END) o ON o.key = n.key
    WHERE n.value IS DISTINCT FROM o.value
  ) f;
  IF v_full THEN
    v_row_changed := true;
    v_changed_kinds := v_kinds; -- även listor som saknas: gamla poster får deleted_at
  END IF;

  IF v_row_changed THEN
    v_id := private.refresh_company_row(p_user, p_key, p_new);
  END IF;

  FOREACH v_kind IN ARRAY v_changed_kinds LOOP
    PERFORM private.sync_company_records(v_id, v_kind,
      CASE WHEN jsonb_typeof(p_new -> v_kind) = 'array' THEN p_new -> v_kind END);
  END LOOP;

  IF cardinality(v_changed_kinds) > 0 THEN
    DELETE FROM public.company_records
    WHERE company_id = v_id AND deleted_at < now() - interval '30 days';
  END IF;
END;
$$;


--
-- Name: sync_company_records(uuid, text, jsonb); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.sync_company_records(p_company uuid, p_kind text, p_list jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    SET enable_nestloop TO 'off'
    AS $$
DECLARE
  v_list jsonb := CASE WHEN jsonb_typeof(p_list) = 'array' THEN p_list ELSE '[]'::jsonb END;
BEGIN
  -- Allt i ett svep (inga loopar: en stor lista ska kosta som en liten).
  WITH cur AS MATERIALIZED (
    SELECT r.id COLLATE "C" AS id, r.data, r.deleted_at, r.position
    FROM public.company_records r
    WHERE r.company_id = p_company AND r.kind = p_kind
  ),
  n0 AS (
    -- Listan, en post per id (sista förekomsten gäller, som förut).
    SELECT DISTINCT ON ((e ->> 'id') COLLATE "C") (e ->> 'id') COLLATE "C" AS id, e, ord
    FROM jsonb_array_elements(v_list) WITH ORDINALITY AS t(e, ord)
    WHERE jsonb_typeof(e) = 'object' AND coalesce(e ->> 'id', '') <> ''
    ORDER BY (e ->> 'id') COLLATE "C", ord DESC
  ),
  n1 AS (
    -- Med postens nuvarande position, om den finns och är aktiv.
    SELECT n0.id, n0.e, n0.ord, cur.position AS old
    FROM n0
    LEFT JOIN cur ON cur.id = n0.id AND cur.deleted_at IS NULL
  ),
  n2 AS (
    -- Ankare: en befintlig post vars position är högre än alla före den i
    -- listan. Ankarna behåller sin plats.
    SELECT n1.*, n1.old IS NOT NULL
      AND n1.old > coalesce(max(n1.old) OVER (ORDER BY n1.ord ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), -9223372036854775807) AS anchor
    FROM n1
  ),
  n3 AS (
    -- För övriga: närmaste ankare före och efter, och vilken lucka de står i.
    SELECT n2.*,
      max(CASE WHEN n2.anchor THEN n2.old END) OVER (ORDER BY n2.ord ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS prev,
      -- Baklänges så att fönstret växer från början (räknas löpande, inte om per rad).
      min(CASE WHEN n2.anchor THEN n2.old END) OVER (ORDER BY n2.ord DESC ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS nxt,
      count(*) FILTER (WHERE n2.anchor) OVER (ORDER BY n2.ord ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS grp,
      row_number() OVER (ORDER BY n2.ord) AS rn
    FROM n2
  ),
  n4 AS (
    SELECT n3.*,
      row_number() OVER (PARTITION BY n3.grp, n3.anchor ORDER BY n3.ord) AS t,
      count(*) OVER (PARTITION BY n3.grp, n3.anchor) AS k
    FROM n3
  ),
  n5 AS (
    -- Ryms inte en lucka mellan två ankare numreras hela listan om. Ett
    -- fönster över hela listan (räknas en gång, inte en gång per rad).
    SELECT n4.*, coalesce(bool_or(NOT n4.anchor AND n4.prev IS NOT NULL AND n4.nxt IS NOT NULL AND n4.nxt - n4.prev - 1 < n4.k) OVER (), false) AS renumber
    FROM n4
  ),
  n AS (
    SELECT n4.id, n4.e,
      CASE
        WHEN n4.renumber THEN n4.rn * 1024
        WHEN n4.anchor THEN n4.old
        WHEN n4.prev IS NOT NULL AND n4.nxt IS NOT NULL THEN n4.prev + n4.t * ((n4.nxt - n4.prev) / (n4.k + 1))
        WHEN n4.prev IS NOT NULL THEN n4.prev + n4.t * 1024
        WHEN n4.nxt IS NOT NULL THEN n4.nxt - (n4.k - n4.t + 1) * 1024
        ELSE n4.t * 1024
      END AS pos
    FROM n5 AS n4
  ),
  diff AS (
    -- Bara det som ändrats: nytt innehåll, ny plats, ny eller återuppstånden
    -- post, och poster som inte längre finns i listan.
    SELECT coalesce(n.id, cur.id) AS id, n.e, n.pos
    FROM n FULL JOIN cur ON cur.id = n.id
    WHERE (n.id IS NULL AND cur.deleted_at IS NULL)
       OR (n.id IS NOT NULL AND (cur.id IS NULL OR cur.deleted_at IS NOT NULL
           OR cur.data IS DISTINCT FROM n.e OR cur.position IS DISTINCT FROM n.pos))
  ),
  upserted AS (
    INSERT INTO public.company_records AS r (company_id, kind, id, data, record_date, position)
    SELECT p_company, p_kind, diff.id, diff.e, diff.e ->> 'date', diff.pos
    FROM diff WHERE diff.e IS NOT NULL
    ON CONFLICT (company_id, kind, id) DO UPDATE
      SET data = EXCLUDED.data, record_date = EXCLUDED.record_date, position = EXCLUDED.position,
          -- Bara en ändring av innehållet räknar upp versionen, inte en flytt.
          version = r.version + CASE WHEN r.data IS DISTINCT FROM EXCLUDED.data OR r.deleted_at IS NOT NULL THEN 1 ELSE 0 END,
          deleted_at = NULL, updated_at = now()
    RETURNING 1
  )
  -- (upserted körs ändå: en skrivande WITH-del körs alltid, även om den inte läses.)
  UPDATE public.company_records r
  SET deleted_at = now(), updated_at = now(), version = r.version + 1
  FROM diff
  WHERE diff.e IS NULL AND r.company_id = p_company AND r.kind = p_kind AND r.id = diff.id;
END;
$$;


--
-- Name: verification_is_booked(jsonb); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.verification_is_booked(p_data jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  SELECT coalesce(p_data ->> 'status', 'booked') <> 'draft';
$$;


--
-- Name: verification_is_protected(jsonb); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.verification_is_protected(p_data jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  SELECT coalesce(p_data ->> 'status', 'booked') <> 'draft'
     AND coalesce(p_data ->> 'source', '') NOT LIKE 'sie_import%';
$$;


--
-- Name: admin_db_stats(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_db_stats() RETURNS json
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT json_build_object(
    'db_bytes', pg_database_size(current_database()),
    'storage_bytes', (SELECT coalesce(sum((metadata ->> 'size')::bigint), 0) FROM storage.objects),
    'storage_objects', (SELECT count(*) FROM storage.objects),
    'user_data_rows', (SELECT count(*) FROM public.user_data)
  );
$$;


--
-- Name: apply_user_data_delta(timestamp with time zone, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.apply_user_data_delta(p_expected_updated_at timestamp with time zone, p_ops jsonb) RETURNS timestamp with time zone
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_state jsonb;
  v_op jsonb;
  v_path text[];
  v_parent text[];
  v_updated timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000';
  END IF;

  SELECT state INTO v_state
  FROM public.user_data
  WHERE user_id = v_uid AND updated_at = p_expected_updated_at
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL; -- någon annan har skrivit sedan klienten läste: slå ihop i appen
  END IF;
  v_state := coalesce(v_state, '{}'::jsonb);

  FOR v_op IN SELECT * FROM jsonb_array_elements(coalesce(p_ops, '[]'::jsonb)) LOOP
    v_path := ARRAY(SELECT jsonb_array_elements_text(v_op -> 'path'));
    IF coalesce(array_length(v_path, 1), 0) = 0 THEN
      RAISE EXCEPTION 'empty path' USING ERRCODE = '22023';
    END IF;
    v_parent := v_path[1:array_length(v_path, 1) - 1];
    IF array_length(v_parent, 1) > 0 AND jsonb_typeof(v_state #> v_parent) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'missing parent %', v_parent USING ERRCODE = '22023';
    END IF;

    CASE v_op ->> 'op'
      WHEN 'set' THEN
        v_state := jsonb_set(v_state, v_path, coalesce(v_op -> 'value', 'null'::jsonb), true);
      WHEN 'unset' THEN
        v_state := v_state #- v_path;
      WHEN 'patch', 'patch_by' THEN
        v_state := jsonb_set(
          v_state, v_path,
          private.apply_keyed_patch(
            v_state #> v_path, v_op -> 'upsert', v_op -> 'remove',
            coalesce((v_op ->> 'prepend')::boolean, false),
            CASE WHEN v_op ->> 'op' = 'patch_by' THEN coalesce(v_op ->> 'key', 'id') ELSE 'id' END
          ),
          true
        );
      ELSE
        RAISE EXCEPTION 'unknown op %', v_op ->> 'op' USING ERRCODE = '22023';
    END CASE;
  END LOOP;

  -- Talar om för speglingen till companies/company_records (private.sync_companies,
  -- supabase-2026-10-25-foretag-och-poster.sql) exakt vad som ändrats, så att
  -- den slipper jämföra hela kontot. Gäller bara den här transaktionen.
  PERFORM set_config('bokix.delta_ops', jsonb_build_object('user', v_uid, 'ops', p_ops)::text, true);

  UPDATE public.user_data
  SET state = v_state
  WHERE user_id = v_uid
  RETURNING updated_at INTO v_updated;
  RETURN v_updated;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: company_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.company_records (
    company_id uuid NOT NULL,
    kind text NOT NULL,
    id text NOT NULL,
    data jsonb NOT NULL,
    record_date text,
    version bigint DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    "position" bigint,
    CONSTRAINT company_records_data_size CHECK ((pg_column_size(data) < 1048576))
);


--
-- Name: backup_company_records_page(uuid, text, text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.backup_company_records_page(p_after_company uuid, p_after_kind text, p_after_id text, p_limit integer) RETURNS SETOF public.company_records
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  SELECT r.*
  FROM public.company_records r
  WHERE p_after_company IS NULL
     OR (r.company_id, r.kind, r.id) > (p_after_company, p_after_kind, p_after_id)
  ORDER BY r.company_id, r.kind, r.id
  LIMIT least(greatest(coalesce(p_limit, 500), 1), 1000);
$$;


--
-- Name: claim_stripe_payment_event(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.claim_stripe_payment_event(p_event_id text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  updated_count integer;
BEGIN
  IF p_event_id IS NULL OR btrim(p_event_id) = '' THEN
    RETURN false;
  END IF;

  UPDATE public.stripe_payment_events
  SET applied_at = now()
  WHERE stripe_event_id = p_event_id
    AND user_id = (select auth.uid())
    AND applied_at IS NULL;

  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN updated_count = 1;
END;
$$;


--
-- Name: companies_mismatch(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.companies_mismatch() RETURNS TABLE(owner_user_id uuid, legacy_key text, reason text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  SELECT * FROM public.companies_mismatch_for(NULL);
$$;


--
-- Name: companies_mismatch_for(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.companies_mismatch_for(p_owner uuid) RETURNS TABLE(owner_user_id uuid, legacy_key text, reason text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  WITH blob AS (
    SELECT d.user_id, c.key, c.value
    FROM public.user_data d
    CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(d.state -> 'companies') = 'object' THEN d.state -> 'companies' ELSE '{}'::jsonb END) c
    WHERE (p_owner IS NULL OR d.user_id = p_owner)
      AND private.storage_mode(d.user_id) <> 'tables_only'
      AND NOT (jsonb_typeof(c.value) = 'object' AND c.value ? '__shared')
  ),
  tab AS (
    SELECT id, owner_user_id, legacy_key FROM public.companies
    WHERE deleted_at IS NULL AND (p_owner IS NULL OR owner_user_id = p_owner)
      AND private.storage_mode(owner_user_id) <> 'tables_only'
  )
  SELECT coalesce(b.user_id, t.owner_user_id), coalesce(b.key, t.legacy_key),
    CASE WHEN t.id IS NULL THEN 'saknas_i_tabellerna'
         WHEN b.key IS NULL THEN 'saknas_i_blobben'
         ELSE 'olika' END
  FROM blob b
  FULL JOIN tab t ON t.owner_user_id = b.user_id AND t.legacy_key = b.key
  WHERE t.id IS NULL OR b.key IS NULL
     OR (jsonb_typeof(b.value) = 'object' AND private.company_fingerprint_blob(b.value) IS DISTINCT FROM private.company_fingerprint_tables(t.id))
     OR jsonb_typeof(b.value) <> 'object'
  UNION ALL
  SELECT c.owner_user_id, c.legacy_key, 'poster_kvar'
  FROM public.companies c
  WHERE c.deleted_at IS NULL AND (p_owner IS NULL OR c.owner_user_id = p_owner) AND EXISTS (
    SELECT 1 FROM public.company_records r
    WHERE r.company_id = c.id AND r.deleted_at IS NULL AND NOT (r.kind = ANY (c.list_fields))
  );
$$;


--
-- Name: companies_owners_to_check(timestamp with time zone, uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.companies_owners_to_check(p_since timestamp with time zone, p_after uuid, p_limit integer) RETURNS TABLE(owner_user_id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  SELECT d.user_id
  FROM public.user_data d
  WHERE (p_after IS NULL OR d.user_id > p_after)
    AND private.storage_mode(d.user_id) <> 'tables_only'
    AND (
      p_since IS NULL
      OR d.updated_at > p_since
      OR EXISTS (SELECT 1 FROM public.companies c WHERE c.owner_user_id = d.user_id AND c.updated_at > p_since)
    )
  ORDER BY d.user_id
  LIMIT greatest(1, least(coalesce(p_limit, 200), 1000));
$$;


--
-- Name: companies_resync(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.companies_resync() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  r record;
  v_n integer := 0;
BEGIN
  FOR r IN SELECT DISTINCT m.owner_user_id, m.legacy_key FROM public.companies_mismatch() m LOOP
    PERFORM private.sync_company(r.owner_user_id, r.legacy_key,
      (SELECT d.state -> 'companies' -> r.legacy_key FROM public.user_data d WHERE d.user_id = r.owner_user_id),
      NULL);
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;


--
-- Name: companies_resync_for(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.companies_resync_for(p_owner uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  r record;
  v_n integer := 0;
BEGIN
  -- Aldrig tabellerna efter en fryst blob.
  IF p_owner IS NOT NULL AND private.storage_mode(p_owner) = 'tables_only' THEN
    RETURN 0;
  END IF;
  FOR r IN SELECT DISTINCT m.owner_user_id, m.legacy_key FROM public.companies_mismatch_for(p_owner) m LOOP
    IF private.storage_mode(r.owner_user_id) = 'tables_only' THEN
      CONTINUE;
    END IF;
    PERFORM private.sync_company(r.owner_user_id, r.legacy_key,
      (SELECT d.state -> 'companies' -> r.legacy_key FROM public.user_data d WHERE d.user_id = r.owner_user_id),
      NULL);
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;


--
-- Name: cron_reminder_page(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cron_reminder_page(p_after uuid, p_limit integer) RETURNS TABLE(user_id uuid, state jsonb)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $_$
  SELECT
    ud.user_id,
    jsonb_build_object(
      'activeCompanyId', ud.state -> 'activeCompanyId',
      'companies', coalesce((
        SELECT jsonb_object_agg(c.key, jsonb_build_object(
          'company', c.value -> 'company',
          'vatPeriods', c.value -> 'vatPeriods',
          'invoices', c.value -> 'invoices',
          'contacts', c.value -> 'contacts',
          'employees', c.value -> 'employees',
          'verifications', (
            SELECT coalesce(jsonb_agg(jsonb_build_object(
              'date', v -> 'date',
              'status', v -> 'status',
              'rows', (
                SELECT coalesce(jsonb_agg(jsonb_build_object('account', r -> 'account', 'debet', r -> 'debet', 'kredit', r -> 'kredit')), '[]'::jsonb)
                FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v -> 'rows') = 'array' THEN v -> 'rows' ELSE '[]'::jsonb END) r
                WHERE left(r ->> 'account', 4) ~ '^3[0-7][0-9]{2}$'
                   OR (r ->> 'account') IN ('2614', '2615', '2645', '3108', '3308', '4515', '4516', '4535', '4536')
              )
            )), '[]'::jsonb)
            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.value -> 'verifications') = 'array' THEN c.value -> 'verifications' ELSE '[]'::jsonb END) v
            WHERE (v ->> 'date') >= to_char(now() - interval '3 years', 'YYYY-MM-DD')
          )
        ))
        FROM jsonb_each(CASE WHEN jsonb_typeof(ud.state -> 'companies') = 'object' THEN ud.state -> 'companies' ELSE '{}'::jsonb END) c
      ), '{}'::jsonb)
    ) AS state
  FROM public.user_data ud
  WHERE ud.state IS NOT NULL
    AND (p_after IS NULL OR ud.user_id > p_after)
  ORDER BY ud.user_id
  LIMIT greatest(1, least(p_limit, 500));
$_$;


--
-- Name: has_paid_access(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.has_paid_access(target_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT
    EXISTS (
      SELECT 1 FROM auth.users u
      WHERE u.id = target_user_id
        AND (
          lower(coalesce(u.email, '')) IN ('alwakiabdullah1@gmail.com', 'abbealwaki08@gmail.com')
          OR (
            (u.raw_app_meta_data ->> 'uf') = 'true'
            AND u.created_at + interval '3 months' > now()
            AND (u.raw_app_meta_data ->> 'uf_closed_at') IS NULL
          )
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.subscriptions s
      WHERE s.user_id = target_user_id
        AND (
          s.status IN ('trialing', 'active')
          OR (
            s.status = 'past_due'
            AND (s.payment_failed_at IS NULL OR s.payment_failed_at > now() - interval '14 days')
          )
        )
    );
$$;


--
-- Name: hit_rate_limit(text, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.hit_rate_limit(p_key text, p_max integer, p_window_seconds integer) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'private', 'pg_temp'
    AS $$
DECLARE
  v_count integer;
BEGIN
  INSERT INTO private.rate_limits AS r (key, count, reset_at)
  VALUES (p_key, 1, now() + make_interval(secs => p_window_seconds))
  ON CONFLICT (key) DO UPDATE SET
    count = CASE WHEN r.reset_at <= now() THEN 1 ELSE r.count + 1 END,
    reset_at = CASE WHEN r.reset_at <= now() THEN now() + make_interval(secs => p_window_seconds) ELSE r.reset_at END
  RETURNING r.count INTO v_count;

  IF random() < 0.01 THEN
    DELETE FROM private.rate_limits WHERE reset_at < now() - interval '1 day';
  END IF;

  RETURN v_count <= p_max;
END;
$$;


--
-- Name: load_companies(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.load_companies() RETURNS json
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_row record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT private.mfa_ok() THEN
    RAISE EXCEPTION 'mfa required' USING ERRCODE = '42501';
  END IF;
  SELECT d.updated_at, coalesce(d.state, '{}'::jsonb) - 'companies' AS top INTO v_row
  FROM public.user_data d WHERE d.user_id = v_uid;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  RETURN json_build_object(
    'updated_at', v_row.updated_at,
    'top', v_row.top,
    'companies', coalesce((
      SELECT json_object_agg(c.legacy_key, private.company_payload(c.id))
      FROM public.companies c
      WHERE c.owner_user_id = v_uid AND c.deleted_at IS NULL
    ), '{}'::json)
  );
END;
$$;


--
-- Name: rebuild_blob_from_tables(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rebuild_blob_from_tables(p_owner uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_companies jsonb;
  v_n integer;
BEGIN
  SELECT coalesce(jsonb_object_agg(c.legacy_key,
      c.extra
      || CASE WHEN c.settings IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('company', c.settings) END
      || CASE WHEN c.accounts IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('accounts', c.accounts) END
      || coalesce((
        SELECT jsonb_object_agg(k, coalesce((
          SELECT jsonb_agg(r.data ORDER BY r.position, r.id)
          FROM public.company_records r
          WHERE r.company_id = c.id AND r.kind = k AND r.deleted_at IS NULL
        ), '[]'::jsonb))
        FROM unnest(c.list_fields) k
      ), '{}'::jsonb)), '{}'::jsonb), count(*)
  INTO v_companies, v_n
  FROM public.companies c
  WHERE c.owner_user_id = p_owner AND c.deleted_at IS NULL;

  PERFORM set_config('bokix.rebuild_blob', p_owner::text, true);
  UPDATE public.user_data SET state = jsonb_set(coalesce(state, '{}'::jsonb), '{companies}', v_companies, true)
  WHERE user_id = p_owner;
  PERFORM set_config('bokix.rebuild_blob', '', true);
  RETURN v_n;
END;
$$;


--
-- Name: rls_auto_enable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;


--
-- Name: save_company_changes(jsonb, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.save_company_changes(p_ops jsonb, p_expected jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_mode text;
  v_kinds text[] := private.record_kinds();
  v_state jsonb;
  v_op jsonb;
  v_path text[];
  v_parent text[];
  v_key text;
  v_field text;
  v_company record;
  v_exp jsonb;
  v_conflicts jsonb := '[]'::jsonb;
  v_touched jsonb := '{}'::jsonb;
  v_updated timestamptz;
  v_versions jsonb := '{}'::jsonb;
  v_rec record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT private.mfa_ok() THEN
    RAISE EXCEPTION 'mfa required' USING ERRCODE = '42501';
  END IF;
  IF NOT private.can_write_user_data(v_uid) THEN
    RAISE EXCEPTION 'payment required' USING ERRCODE = '42501';
  END IF;
  v_mode := private.storage_mode(v_uid);
  IF v_mode NOT IN ('tables', 'tables_only') THEN
    RAISE EXCEPTION 'not in tables mode' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_ops) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'ops must be an array' USING ERRCODE = '22023';
  END IF;
  p_expected := CASE WHEN jsonb_typeof(p_expected) = 'object' THEN p_expected ELSE '{}'::jsonb END;

  -- Låser kontot: sparningar för samma konto sker en i taget.
  SELECT state INTO v_state FROM public.user_data WHERE user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no user_data row' USING ERRCODE = '22023';
  END IF;
  v_state := coalesce(v_state, '{}'::jsonb);

  -- 1. Krockkontroll mot tabellerna (samma som steg 4a).
  FOR v_op IN SELECT * FROM jsonb_array_elements(p_ops) LOOP
    v_path := ARRAY(SELECT jsonb_array_elements_text(v_op -> 'path'));
    IF coalesce(cardinality(v_path), 0) = 0 THEN
      RAISE EXCEPTION 'empty path' USING ERRCODE = '22023';
    END IF;
    IF v_path[1] IS DISTINCT FROM 'companies' THEN
      CONTINUE;
    END IF;
    IF cardinality(v_path) = 1 THEN
      RAISE EXCEPTION 'whole companies object cannot be set in tables mode' USING ERRCODE = '22023';
    END IF;
    v_key := v_path[2];
    v_exp := p_expected -> v_key;
    SELECT id, version INTO v_company
    FROM public.companies WHERE owner_user_id = v_uid AND legacy_key = v_key AND deleted_at IS NULL;
    v_touched := v_touched || jsonb_build_object(v_key, true);

    IF cardinality(v_path) = 2 THEN
      IF v_op ->> 'op' = 'set' AND v_company.id IS NOT NULL THEN
        v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object('key', v_key, 'what', 'företaget finns redan'));
      ELSIF v_op ->> 'op' = 'unset' AND v_company.id IS NOT NULL
            AND (v_exp ->> 'company')::bigint IS DISTINCT FROM v_company.version THEN
        v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object('key', v_key, 'what', 'company'));
      END IF;
      CONTINUE;
    END IF;

    IF v_company.id IS NULL THEN
      v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object('key', v_key, 'what', 'saknas'));
      CONTINUE;
    END IF;
    v_field := v_path[3];

    IF v_field = ANY (v_kinds) AND cardinality(v_path) = 3 AND v_op ->> 'op' = 'patch' THEN
      FOR v_rec IN
        WITH ids AS (
          SELECT e ->> 'id' AS id FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_op -> 'upsert') = 'array' THEN v_op -> 'upsert' ELSE '[]'::jsonb END) e
          WHERE jsonb_typeof(e) = 'object' AND coalesce(e ->> 'id', '') <> ''
          UNION
          SELECT value #>> '{}' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_op -> 'remove') = 'array' THEN v_op -> 'remove' ELSE '[]'::jsonb END)
        )
        SELECT ids.id, cur.version AS cur, (v_exp -> 'records' -> v_field ->> ids.id)::bigint AS exp,
               EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_op -> 'remove') = 'array' THEN v_op -> 'remove' ELSE '[]'::jsonb END) x WHERE x #>> '{}' = ids.id) AS removing
        FROM ids
        LEFT JOIN public.company_records cur
          ON cur.company_id = v_company.id AND cur.kind = v_field AND cur.id = ids.id AND cur.deleted_at IS NULL
      LOOP
        IF v_rec.cur IS DISTINCT FROM v_rec.exp AND NOT (v_rec.removing AND v_rec.cur IS NULL) THEN
          v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object('key', v_key, 'what', v_field, 'id', v_rec.id));
        END IF;
      END LOOP;
    ELSIF v_field = ANY (v_kinds) AND cardinality(v_path) = 3 AND v_op ->> 'op' IN ('set', 'unset') THEN
      IF coalesce((
          SELECT jsonb_object_agg(cur.id, cur.version) FROM public.company_records cur
          WHERE cur.company_id = v_company.id AND cur.kind = v_field AND cur.deleted_at IS NULL
        ), '{}'::jsonb) IS DISTINCT FROM coalesce(v_exp -> 'records' -> v_field, '{}'::jsonb) THEN
        v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object('key', v_key, 'what', v_field));
      END IF;
    ELSIF (v_exp ->> 'company')::bigint IS DISTINCT FROM v_company.version THEN
      v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object('key', v_key, 'what', 'company'));
    END IF;
  END LOOP;

  IF jsonb_array_length(v_conflicts) > 0 THEN
    RETURN jsonb_build_object('ok', false, 'conflicts', v_conflicts);
  END IF;

  IF v_mode = 'tables_only' THEN
    -- 2. Direkt på tabellerna.
    PERFORM private.apply_ops_to_tables(v_uid, p_ops);
    SELECT updated_at INTO v_updated FROM public.user_data WHERE user_id = v_uid;
  ELSE
    -- 2. Som i steg 4a: via blobben, triggern speglar.
    FOR v_op IN SELECT * FROM jsonb_array_elements(p_ops) LOOP
      v_path := ARRAY(SELECT jsonb_array_elements_text(v_op -> 'path'));
      v_parent := v_path[1:array_length(v_path, 1) - 1];
      IF array_length(v_parent, 1) > 0 AND jsonb_typeof(v_state #> v_parent) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'missing parent %', v_parent USING ERRCODE = '22023';
      END IF;
      CASE v_op ->> 'op'
        WHEN 'set' THEN
          v_state := jsonb_set(v_state, v_path, coalesce(v_op -> 'value', 'null'::jsonb), true);
        WHEN 'unset' THEN
          v_state := v_state #- v_path;
        WHEN 'patch', 'patch_by' THEN
          v_state := jsonb_set(
            v_state, v_path,
            private.apply_keyed_patch(
              v_state #> v_path, v_op -> 'upsert', v_op -> 'remove',
              coalesce((v_op ->> 'prepend')::boolean, false),
              CASE WHEN v_op ->> 'op' = 'patch_by' THEN coalesce(v_op ->> 'key', 'id') ELSE 'id' END
            ),
            true
          );
        ELSE
          RAISE EXCEPTION 'unknown op %', v_op ->> 'op' USING ERRCODE = '22023';
      END CASE;
    END LOOP;
    PERFORM set_config('bokix.delta_ops', jsonb_build_object('user', v_uid, 'ops', p_ops)::text, true);
    UPDATE public.user_data SET state = v_state WHERE user_id = v_uid
    RETURNING updated_at INTO v_updated;
    IF EXISTS (
      SELECT 1 FROM public.system_events
      WHERE kind = 'company_sync_failed' AND created_at >= now() AND detail LIKE '%' || v_uid::text || '%'
    ) THEN
      RAISE EXCEPTION 'sync to tables failed' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- 3. De nya versionerna för det som rördes.
  SELECT coalesce(jsonb_object_agg(c.legacy_key, jsonb_build_object(
      'company', c.version,
      'records', coalesce((
        SELECT jsonb_object_agg(k.kind, k.m) FROM (
          SELECT r.kind, jsonb_object_agg(r.id, r.version) AS m
          FROM public.company_records r
          WHERE r.company_id = c.id AND r.deleted_at IS NULL AND r.updated_at >= now()
          GROUP BY r.kind
        ) k
      ), '{}'::jsonb))), '{}'::jsonb)
  INTO v_versions
  FROM public.companies c
  WHERE c.owner_user_id = v_uid AND c.deleted_at IS NULL AND v_touched ? c.legacy_key;

  RETURN jsonb_build_object('ok', true, 'updated_at', v_updated, 'versions', v_versions);
END;
$$;


--
-- Name: server_apply_company_ops(uuid, text, timestamp with time zone, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.server_apply_company_ops(p_owner uuid, p_key text, p_expected_updated_at timestamp with time zone, p_ops jsonb) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
BEGIN
  IF private.storage_mode(p_owner) <> 'tables_only' THEN
    RAISE EXCEPTION 'owner is not tables_only' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.user_data WHERE user_id = p_owner FOR UPDATE;
  IF p_expected_updated_at IS NOT NULL AND (
    SELECT updated_at FROM public.companies WHERE owner_user_id = p_owner AND legacy_key = p_key AND deleted_at IS NULL
  ) IS DISTINCT FROM p_expected_updated_at THEN
    RETURN false;
  END IF;
  PERFORM private.apply_ops_to_tables(p_owner, p_ops);
  RETURN true;
END;
$$;


--
-- Name: server_read_companies(uuid, text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.server_read_companies(p_owner uuid, p_kinds text[] DEFAULT NULL::text[]) RETURNS json
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  SELECT coalesce(json_object_agg(c.legacy_key, private.company_payload(c.id, p_kinds)), '{}'::json)
  FROM public.companies c
  WHERE c.owner_user_id = p_owner AND c.deleted_at IS NULL;
$$;


--
-- Name: server_read_company(uuid, text, text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.server_read_company(p_owner uuid, p_company text, p_kinds text[] DEFAULT NULL::text[]) RETURNS json
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  SELECT json_build_object('key', c.legacy_key, 'payload', private.company_payload(c.id, p_kinds))
  FROM public.companies c
  WHERE c.owner_user_id = p_owner AND c.deleted_at IS NULL
    AND (c.legacy_key = p_company OR c.legacy_company_id = p_company)
  ORDER BY (c.legacy_key = p_company) DESC, c.legacy_key
  LIMIT 1;
$$;


--
-- Name: set_company_field(uuid, text, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_company_field(p_user_id uuid, p_company_id text, p_field text, p_value jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
BEGIN
  IF p_field NOT IN (
    'accounts', 'verifications', 'invoices', 'quotes', 'expenses', 'contacts',
    'articles', 'projects', 'timeEntries', 'timeReportStatuses',
    'billableTimeEntries', 'recurringTemplates', 'verificationTemplates',
    'vatPeriods', 'reviewHistory', 'employees', 'payrollRuns', 'agiReports', 'company',
    'bankTransactions',
    -- Underlag att koppla (2026-11-14): kvitton och fakturor sparade utan
    -- avläsning, tills de kopplas till en verifikation.
    'documents'
  ) THEN
    RAISE EXCEPTION 'Ogiltigt fält för set_company_field: %', p_field;
  END IF;

  IF private.storage_mode(p_user_id) = 'tables_only' THEN
    IF EXISTS (SELECT 1 FROM public.companies WHERE owner_user_id = p_user_id AND legacy_key = p_company_id AND deleted_at IS NULL) THEN
      PERFORM 1 FROM public.user_data WHERE user_id = p_user_id FOR UPDATE;
      PERFORM private.apply_ops_to_tables(p_user_id,
        jsonb_build_array(jsonb_build_object('op', 'set', 'path', jsonb_build_array('companies', p_company_id, p_field), 'value', p_value)));
    END IF;
    RETURN;
  END IF;

  IF p_field = 'company' THEN
    p_value := private.pin_connections(p_value,
      (SELECT state #> ARRAY['companies', p_company_id, 'company'] FROM public.user_data WHERE user_id = p_user_id));
  END IF;

  UPDATE public.user_data
  SET state = jsonb_set(
    coalesce(state, '{}'::jsonb),
    ARRAY['companies', p_company_id, p_field],
    p_value,
    true
  )
  WHERE user_id = p_user_id
    AND state #> ARRAY['companies', p_company_id] IS NOT NULL;
END;
$$;


--
-- Name: set_company_stripe_account(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_company_stripe_account(p_user_id uuid, p_company_id text, p_stripe_account_id text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
BEGIN
  PERFORM set_config('bokix.connection_write', p_user_id::text, true);
  IF private.storage_mode(p_user_id) = 'tables_only' THEN
    PERFORM 1 FROM public.user_data WHERE user_id = p_user_id FOR UPDATE;
    PERFORM private.apply_ops_to_tables(p_user_id, jsonb_build_array(jsonb_build_object(
      'op', 'set', 'path', jsonb_build_array('companies', p_company_id, 'company', 'stripeAccountId'), 'value', to_jsonb(p_stripe_account_id))));
  ELSE
    UPDATE public.user_data
    SET state = jsonb_set(
      coalesce(state, '{}'::jsonb),
      ARRAY['companies', p_company_id, 'company', 'stripeAccountId'],
      to_jsonb(p_stripe_account_id),
      true
    )
    WHERE user_id = p_user_id;
  END IF;
  PERFORM set_config('bokix.connection_write', '', true);
END;
$$;


--
-- Name: set_company_zettle_tokens(uuid, text, text, text, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_company_zettle_tokens(p_user_id uuid, p_company_id text, p_access_token text, p_refresh_token text, p_expires_at timestamp with time zone) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
BEGIN
  PERFORM set_config('bokix.connection_write', p_user_id::text, true);
  IF private.storage_mode(p_user_id) = 'tables_only' THEN
    PERFORM 1 FROM public.user_data WHERE user_id = p_user_id FOR UPDATE;
    PERFORM private.apply_ops_to_tables(p_user_id, jsonb_build_array(
      jsonb_build_object('op', 'set', 'path', jsonb_build_array('companies', p_company_id, 'company', 'zettleAccessToken'), 'value', to_jsonb(p_access_token)),
      jsonb_build_object('op', 'set', 'path', jsonb_build_array('companies', p_company_id, 'company', 'zettleRefreshToken'), 'value', to_jsonb(p_refresh_token)),
      jsonb_build_object('op', 'set', 'path', jsonb_build_array('companies', p_company_id, 'company', 'zettleTokenExpiresAt'), 'value', to_jsonb(p_expires_at))));
  ELSE
    UPDATE public.user_data
    SET state = jsonb_set(
      jsonb_set(
        jsonb_set(
          coalesce(state, '{}'::jsonb),
          ARRAY['companies', p_company_id, 'company', 'zettleAccessToken'],
          to_jsonb(p_access_token),
          true
        ),
        ARRAY['companies', p_company_id, 'company', 'zettleRefreshToken'],
        to_jsonb(p_refresh_token),
        true
      ),
      ARRAY['companies', p_company_id, 'company', 'zettleTokenExpiresAt'],
      to_jsonb(p_expires_at),
      true
    )
    WHERE user_id = p_user_id;
  END IF;
  PERFORM set_config('bokix.connection_write', '', true);
END;
$$;


--
-- Name: set_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


--
-- Name: status_record(text, text, integer, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.status_record(p_component text, p_status text, p_ms integer, p_note text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
DECLARE
  v_day date := (now() AT TIME ZONE 'Europe/Stockholm')::date;
BEGIN
  INSERT INTO public.status_checks (component, status, ms, note) VALUES (p_component, p_status, p_ms, p_note);
  INSERT INTO public.status_daily (day, component, ok, degraded, down)
  VALUES (v_day, p_component, (p_status = 'ok')::int, (p_status = 'degraded')::int, (p_status = 'down')::int)
  ON CONFLICT (day, component) DO UPDATE SET
    ok = public.status_daily.ok + EXCLUDED.ok,
    degraded = public.status_daily.degraded + EXCLUDED.degraded,
    down = public.status_daily.down + EXCLUDED.down;
  -- Enskilda kollar behövs bara en vecka (felsökning); summorna räcker sedan.
  DELETE FROM public.status_checks WHERE checked_at < now() - interval '7 days' AND random() < 0.01;
END;
$$;


--
-- Name: rate_limits; Type: TABLE; Schema: private; Owner: -
--

CREATE TABLE private.rate_limits (
    key text NOT NULL,
    count integer NOT NULL,
    reset_at timestamp with time zone NOT NULL
);


--
-- Name: audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id text NOT NULL,
    owner_user_id uuid NOT NULL,
    actor_user_id uuid NOT NULL,
    actor_email text NOT NULL,
    action text NOT NULL,
    description text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: companies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.companies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_user_id uuid NOT NULL,
    legacy_key text NOT NULL,
    legacy_company_id text,
    settings jsonb,
    accounts jsonb,
    extra jsonb DEFAULT '{}'::jsonb NOT NULL,
    list_fields text[] DEFAULT '{}'::text[] NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 1 NOT NULL
);


--
-- Name: company_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.company_members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_user_id uuid NOT NULL,
    company_id text NOT NULL,
    invited_email text NOT NULL,
    member_user_id uuid,
    role text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    invite_token uuid DEFAULT gen_random_uuid() NOT NULL,
    invited_at timestamp with time zone DEFAULT now(),
    expires_at timestamp with time zone DEFAULT (now() + '7 days'::interval),
    redeemed_at timestamp with time zone,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    page_access jsonb,
    is_accountant boolean DEFAULT false NOT NULL,
    CONSTRAINT company_members_role_check CHECK ((role = ANY (ARRAY['editor'::text, 'viewer'::text]))),
    CONSTRAINT company_members_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'revoked'::text])))
);


--
-- Name: contact_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contact_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    email text NOT NULL,
    topic text NOT NULL,
    message text NOT NULL,
    email_sent boolean DEFAULT false NOT NULL,
    handled_at timestamp with time zone,
    handled_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cron_progress; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cron_progress (
    id text NOT NULL,
    cursor_value text,
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: email_senders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_senders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    company_id text NOT NULL,
    provider text DEFAULT 'custom'::text NOT NULL,
    from_email text NOT NULL,
    from_name text,
    host text NOT NULL,
    port integer NOT NULL,
    secure boolean DEFAULT true NOT NULL,
    username text NOT NULL,
    secret text NOT NULL,
    verified_at timestamp with time zone,
    last_error text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: inbox_addresses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inbox_addresses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_user_id uuid NOT NULL,
    company_id text NOT NULL,
    token text NOT NULL,
    last_received_at timestamp with time zone,
    gmail_confirmation_code text,
    gmail_confirmation_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    allowed_senders text[] DEFAULT '{}'::text[] NOT NULL,
    last_blocked_from text,
    last_blocked_at timestamp with time zone
);


--
-- Name: inbox_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inbox_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_user_id uuid NOT NULL,
    company_id text NOT NULL,
    source text DEFAULT 'email'::text NOT NULL,
    email_id text,
    from_email text,
    from_name text,
    subject text,
    file_url text,
    file_name text DEFAULT ''::text NOT NULL,
    content_type text,
    size_bytes integer,
    status text DEFAULT 'new'::text NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    imported_at timestamp with time zone,
    CONSTRAINT inbox_items_status_check CHECK ((status = ANY (ARRAY['new'::text, 'imported'::text, 'ignored'::text])))
);


--
-- Name: login_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.login_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    device text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: onboarding_emails; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.onboarding_emails (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    step text NOT NULL,
    sent_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: security_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.security_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    type text NOT NULL,
    email text,
    detail text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: status_checks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.status_checks (
    id bigint NOT NULL,
    component text NOT NULL,
    status text NOT NULL,
    ms integer,
    note text,
    checked_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT status_checks_status_check CHECK ((status = ANY (ARRAY['ok'::text, 'degraded'::text, 'down'::text])))
);


--
-- Name: status_checks_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.status_checks ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.status_checks_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: status_daily; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.status_daily (
    day date NOT NULL,
    component text NOT NULL,
    ok integer DEFAULT 0 NOT NULL,
    degraded integer DEFAULT 0 NOT NULL,
    down integer DEFAULT 0 NOT NULL
);


--
-- Name: status_incidents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.status_incidents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    body text,
    components text[] DEFAULT '{}'::text[] NOT NULL,
    status text DEFAULT 'investigating'::text NOT NULL,
    impact text DEFAULT 'degraded'::text NOT NULL,
    starts_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by text,
    CONSTRAINT status_incidents_impact_check CHECK ((impact = ANY (ARRAY['degraded'::text, 'down'::text, 'maintenance'::text]))),
    CONSTRAINT status_incidents_status_check CHECK ((status = ANY (ARRAY['investigating'::text, 'identified'::text, 'monitoring'::text, 'resolved'::text, 'maintenance'::text])))
);


--
-- Name: storage_modes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.storage_modes (
    user_id uuid NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mode text DEFAULT 'blob'::text NOT NULL,
    switched_at timestamp with time zone DEFAULT now() NOT NULL,
    note text,
    CONSTRAINT storage_modes_mode_check CHECK ((mode = ANY (ARRAY['blob'::text, 'tables'::text, 'tables_only'::text])))
);


--
-- Name: stripe_ledger_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stripe_ledger_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    company_id text NOT NULL,
    stripe_account_id text NOT NULL,
    stripe_balance_transaction_id text NOT NULL,
    type text NOT NULL,
    amount numeric NOT NULL,
    fee numeric DEFAULT 0 NOT NULL,
    currency text NOT NULL,
    description text,
    source_id text,
    created_at_stripe timestamp with time zone NOT NULL,
    matched_invoice_id text,
    platform_fee_amount numeric,
    reviewed_at timestamp with time zone,
    verification_id text,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: stripe_payment_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stripe_payment_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    stripe_event_id text NOT NULL,
    user_id uuid NOT NULL,
    company_id text NOT NULL,
    invoice_id text NOT NULL,
    amount_total numeric,
    currency text,
    paid_at timestamp with time zone NOT NULL,
    applied_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    stripe_customer_id text,
    stripe_subscription_id text,
    status text NOT NULL,
    trial_ends_at timestamp with time zone,
    current_period_end timestamp with time zone,
    cancel_at_period_end boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    trial_reminder_sent_at timestamp with time zone,
    company_id text DEFAULT ''::text NOT NULL,
    plan text,
    payment_failed_at timestamp with time zone,
    payment_reminder_stage integer DEFAULT 0 NOT NULL,
    card_expiry_reminded_for text
);


--
-- Name: system_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.system_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    kind text NOT NULL,
    detail text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: trustpilot_invites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trustpilot_invites (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    stripe_subscription_id text NOT NULL,
    stripe_invoice_id text NOT NULL,
    customer_email text NOT NULL,
    paid_at timestamp with time zone NOT NULL,
    scheduled_at timestamp with time zone NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    last_error text,
    sent_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT trustpilot_invites_attempts_check CHECK ((attempts >= 0)),
    CONSTRAINT trustpilot_invites_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'sending'::text, 'sent'::text, 'failed'::text])))
);


--
-- Name: user_data; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_data (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    state jsonb,
    onboarding_completed boolean DEFAULT false,
    onboarding_skipped boolean DEFAULT false,
    company_name text,
    company_orgnr text,
    contact_details jsonb,
    company_settings jsonb,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: user_data_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_data_history (
    id bigint NOT NULL,
    user_id uuid NOT NULL,
    state jsonb,
    reason text NOT NULL,
    old_bytes integer,
    new_bytes integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: user_data_history_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.user_data_history ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.user_data_history_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: zettle_ledger_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.zettle_ledger_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    company_id text NOT NULL,
    zettle_purchase_uuid text NOT NULL,
    purchase_number bigint,
    amount numeric NOT NULL,
    vat_amount numeric DEFAULT 0 NOT NULL,
    currency text NOT NULL,
    is_refund boolean DEFAULT false NOT NULL,
    payment_type text,
    created_at_zettle timestamp with time zone NOT NULL,
    reviewed_at timestamp with time zone,
    verification_id text,
    created_at timestamp with time zone DEFAULT now(),
    kind text DEFAULT 'purchase'::text NOT NULL,
    giftcard_amount numeric DEFAULT 0 NOT NULL
);


--
-- Name: rate_limits rate_limits_pkey; Type: CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.rate_limits
    ADD CONSTRAINT rate_limits_pkey PRIMARY KEY (key);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);


--
-- Name: companies companies_owner_user_id_legacy_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.companies
    ADD CONSTRAINT companies_owner_user_id_legacy_key_key UNIQUE (owner_user_id, legacy_key);


--
-- Name: companies companies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.companies
    ADD CONSTRAINT companies_pkey PRIMARY KEY (id);


--
-- Name: company_members company_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_members
    ADD CONSTRAINT company_members_pkey PRIMARY KEY (id);


--
-- Name: company_records company_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_records
    ADD CONSTRAINT company_records_pkey PRIMARY KEY (company_id, kind, id);


--
-- Name: contact_messages contact_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_messages
    ADD CONSTRAINT contact_messages_pkey PRIMARY KEY (id);


--
-- Name: cron_progress cron_progress_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cron_progress
    ADD CONSTRAINT cron_progress_pkey PRIMARY KEY (id);


--
-- Name: email_senders email_senders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_senders
    ADD CONSTRAINT email_senders_pkey PRIMARY KEY (id);


--
-- Name: email_senders email_senders_user_id_company_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_senders
    ADD CONSTRAINT email_senders_user_id_company_id_key UNIQUE (user_id, company_id);


--
-- Name: inbox_addresses inbox_addresses_owner_user_id_company_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbox_addresses
    ADD CONSTRAINT inbox_addresses_owner_user_id_company_id_key UNIQUE (owner_user_id, company_id);


--
-- Name: inbox_addresses inbox_addresses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbox_addresses
    ADD CONSTRAINT inbox_addresses_pkey PRIMARY KEY (id);


--
-- Name: inbox_addresses inbox_addresses_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbox_addresses
    ADD CONSTRAINT inbox_addresses_token_key UNIQUE (token);


--
-- Name: inbox_items inbox_items_email_id_file_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbox_items
    ADD CONSTRAINT inbox_items_email_id_file_name_key UNIQUE (email_id, file_name);


--
-- Name: inbox_items inbox_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbox_items
    ADD CONSTRAINT inbox_items_pkey PRIMARY KEY (id);


--
-- Name: login_events login_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.login_events
    ADD CONSTRAINT login_events_pkey PRIMARY KEY (id);


--
-- Name: onboarding_emails onboarding_emails_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.onboarding_emails
    ADD CONSTRAINT onboarding_emails_id_key UNIQUE (id);


--
-- Name: onboarding_emails onboarding_emails_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.onboarding_emails
    ADD CONSTRAINT onboarding_emails_pkey PRIMARY KEY (user_id, step);


--
-- Name: security_events security_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.security_events
    ADD CONSTRAINT security_events_pkey PRIMARY KEY (id);


--
-- Name: status_checks status_checks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.status_checks
    ADD CONSTRAINT status_checks_pkey PRIMARY KEY (id);


--
-- Name: status_daily status_daily_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.status_daily
    ADD CONSTRAINT status_daily_pkey PRIMARY KEY (day, component);


--
-- Name: status_incidents status_incidents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.status_incidents
    ADD CONSTRAINT status_incidents_pkey PRIMARY KEY (id);


--
-- Name: storage_modes storage_modes_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_modes
    ADD CONSTRAINT storage_modes_id_key UNIQUE (id);


--
-- Name: storage_modes storage_modes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_modes
    ADD CONSTRAINT storage_modes_pkey PRIMARY KEY (user_id);


--
-- Name: stripe_ledger_events stripe_ledger_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stripe_ledger_events
    ADD CONSTRAINT stripe_ledger_events_pkey PRIMARY KEY (id);


--
-- Name: stripe_ledger_events stripe_ledger_events_stripe_balance_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stripe_ledger_events
    ADD CONSTRAINT stripe_ledger_events_stripe_balance_transaction_id_key UNIQUE (stripe_balance_transaction_id);


--
-- Name: stripe_payment_events stripe_payment_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stripe_payment_events
    ADD CONSTRAINT stripe_payment_events_pkey PRIMARY KEY (id);


--
-- Name: stripe_payment_events stripe_payment_events_stripe_event_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stripe_payment_events
    ADD CONSTRAINT stripe_payment_events_stripe_event_id_key UNIQUE (stripe_event_id);


--
-- Name: subscriptions subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_pkey PRIMARY KEY (id);


--
-- Name: subscriptions subscriptions_stripe_subscription_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_stripe_subscription_id_key UNIQUE (stripe_subscription_id);


--
-- Name: subscriptions subscriptions_user_company_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_user_company_unique UNIQUE (user_id, company_id);


--
-- Name: system_events system_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_events
    ADD CONSTRAINT system_events_pkey PRIMARY KEY (id);


--
-- Name: trustpilot_invites trustpilot_invites_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trustpilot_invites
    ADD CONSTRAINT trustpilot_invites_pkey PRIMARY KEY (id);


--
-- Name: trustpilot_invites trustpilot_invites_stripe_invoice_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trustpilot_invites
    ADD CONSTRAINT trustpilot_invites_stripe_invoice_id_key UNIQUE (stripe_invoice_id);


--
-- Name: trustpilot_invites trustpilot_invites_stripe_subscription_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trustpilot_invites
    ADD CONSTRAINT trustpilot_invites_stripe_subscription_id_key UNIQUE (stripe_subscription_id);


--
-- Name: trustpilot_invites trustpilot_invites_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trustpilot_invites
    ADD CONSTRAINT trustpilot_invites_user_id_key UNIQUE (user_id);


--
-- Name: user_data_history user_data_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_data_history
    ADD CONSTRAINT user_data_history_pkey PRIMARY KEY (id);


--
-- Name: user_data user_data_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_data
    ADD CONSTRAINT user_data_pkey PRIMARY KEY (id);


--
-- Name: user_data user_data_state_size; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.user_data
    ADD CONSTRAINT user_data_state_size CHECK ((octet_length((state)::text) <= 20971520)) NOT VALID;


--
-- Name: user_data user_data_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_data
    ADD CONSTRAINT user_data_user_id_key UNIQUE (user_id);


--
-- Name: zettle_ledger_events zettle_ledger_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zettle_ledger_events
    ADD CONSTRAINT zettle_ledger_events_pkey PRIMARY KEY (id);


--
-- Name: zettle_ledger_events zettle_ledger_events_zettle_purchase_uuid_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zettle_ledger_events
    ADD CONSTRAINT zettle_ledger_events_zettle_purchase_uuid_key UNIQUE (zettle_purchase_uuid);


--
-- Name: audit_log_company_id_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_log_company_id_created_at_idx ON public.audit_log USING btree (company_id, created_at DESC);


--
-- Name: companies_legacy_company_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX companies_legacy_company_id ON public.companies USING btree (legacy_company_id);


--
-- Name: companies_owner_updated; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX companies_owner_updated ON public.companies USING btree (owner_user_id, updated_at);


--
-- Name: company_members_active_invite_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX company_members_active_invite_unique ON public.company_members USING btree (owner_user_id, company_id, invited_email) WHERE (status = ANY (ARRAY['pending'::text, 'active'::text]));


--
-- Name: company_members_invite_token_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX company_members_invite_token_idx ON public.company_members USING btree (invite_token);


--
-- Name: company_members_member_user_id_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX company_members_member_user_id_status_idx ON public.company_members USING btree (member_user_id, status);


--
-- Name: company_records_by_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX company_records_by_date ON public.company_records USING btree (company_id, kind, record_date) WHERE (deleted_at IS NULL);


--
-- Name: company_records_by_position; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX company_records_by_position ON public.company_records USING btree (company_id, kind, "position", id) WHERE (deleted_at IS NULL);


--
-- Name: company_records_deleted; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX company_records_deleted ON public.company_records USING btree (company_id, deleted_at) WHERE (deleted_at IS NOT NULL);


--
-- Name: contact_messages_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contact_messages_created_at_idx ON public.contact_messages USING btree (created_at DESC);


--
-- Name: idx_user_data_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_data_user_id ON public.user_data USING btree (user_id);


--
-- Name: inbox_items_company_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inbox_items_company_status_idx ON public.inbox_items USING btree (owner_user_id, company_id, status, received_at DESC);


--
-- Name: login_events_user_id_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX login_events_user_id_created_at_idx ON public.login_events USING btree (user_id, created_at DESC);


--
-- Name: security_events_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX security_events_created_at_idx ON public.security_events USING btree (created_at DESC);


--
-- Name: status_checks_component_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX status_checks_component_time ON public.status_checks USING btree (component, checked_at DESC);


--
-- Name: status_incidents_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX status_incidents_time ON public.status_incidents USING btree (starts_at DESC);


--
-- Name: stripe_ledger_events_company_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stripe_ledger_events_company_pending_idx ON public.stripe_ledger_events USING btree (company_id) WHERE (reviewed_at IS NULL);


--
-- Name: stripe_payment_events_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stripe_payment_events_user_id_idx ON public.stripe_payment_events USING btree (user_id);


--
-- Name: subscriptions_payment_failed_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX subscriptions_payment_failed_idx ON public.subscriptions USING btree (payment_failed_at) WHERE (payment_failed_at IS NOT NULL);


--
-- Name: system_events_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX system_events_created_at_idx ON public.system_events USING btree (created_at DESC);


--
-- Name: trustpilot_invites_due_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX trustpilot_invites_due_idx ON public.trustpilot_invites USING btree (scheduled_at) WHERE (status = 'pending'::text);


--
-- Name: user_data_history_user_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_data_history_user_created ON public.user_data_history USING btree (user_id, created_at DESC);


--
-- Name: zettle_ledger_events_company_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX zettle_ledger_events_company_pending_idx ON public.zettle_ledger_events USING btree (company_id) WHERE (reviewed_at IS NULL);


--
-- Name: companies guard_company_connections; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guard_company_connections BEFORE INSERT OR UPDATE OF settings ON public.companies FOR EACH ROW EXECUTE FUNCTION private.guard_company_connections();


--
-- Name: company_members guard_company_members; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guard_company_members BEFORE INSERT OR UPDATE ON public.company_members FOR EACH ROW EXECUTE FUNCTION private.guard_company_members();


--
-- Name: stripe_ledger_events guard_stripe_ledger_event; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guard_stripe_ledger_event BEFORE UPDATE ON public.stripe_ledger_events FOR EACH ROW EXECUTE FUNCTION private.guard_stripe_ledger_event();


--
-- Name: stripe_payment_events guard_stripe_payment_event; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guard_stripe_payment_event BEFORE UPDATE ON public.stripe_payment_events FOR EACH ROW EXECUTE FUNCTION private.guard_stripe_payment_event();


--
-- Name: user_data guard_tables_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guard_tables_only BEFORE UPDATE OF state ON public.user_data FOR EACH ROW EXECUTE FUNCTION private.guard_tables_only();


--
-- Name: user_data guard_user_data_connections; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guard_user_data_connections BEFORE INSERT OR UPDATE ON public.user_data FOR EACH ROW EXECUTE FUNCTION private.guard_user_data_connections();


--
-- Name: company_records guard_verification_records; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guard_verification_records BEFORE INSERT OR UPDATE ON public.company_records FOR EACH ROW WHEN ((new.kind = 'verifications'::text)) EXECUTE FUNCTION private.guard_verification_records();


--
-- Name: zettle_ledger_events guard_zettle_ledger_event; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guard_zettle_ledger_event BEFORE UPDATE ON public.zettle_ledger_events FOR EACH ROW EXECUTE FUNCTION private.guard_zettle_ledger_event();


--
-- Name: companies keep_company_id; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER keep_company_id BEFORE UPDATE ON public.companies FOR EACH ROW EXECUTE FUNCTION private.keep_company_id();


--
-- Name: user_data keep_user_data_before_shrink; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER keep_user_data_before_shrink AFTER DELETE OR UPDATE OF state ON public.user_data FOR EACH ROW EXECUTE FUNCTION private.keep_user_data_before_shrink();


--
-- Name: companies new_owner_tables_mode; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER new_owner_tables_mode AFTER INSERT ON public.companies FOR EACH ROW EXECUTE FUNCTION private.new_owner_tables_mode();


--
-- Name: company_members set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.company_members FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: subscriptions set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: user_data set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.user_data FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: user_data sync_companies; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sync_companies AFTER INSERT OR UPDATE OF state ON public.user_data FOR EACH ROW EXECUTE FUNCTION private.sync_companies();


--
-- Name: companies companies_owner_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.companies
    ADD CONSTRAINT companies_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES public.user_data(user_id) ON DELETE CASCADE;


--
-- Name: company_records company_records_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_records
    ADD CONSTRAINT company_records_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;


--
-- Name: email_senders email_senders_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_senders
    ADD CONSTRAINT email_senders_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: inbox_addresses inbox_addresses_owner_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbox_addresses
    ADD CONSTRAINT inbox_addresses_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: inbox_items inbox_items_owner_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbox_items
    ADD CONSTRAINT inbox_items_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: onboarding_emails onboarding_emails_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.onboarding_emails
    ADD CONSTRAINT onboarding_emails_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: storage_modes storage_modes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_modes
    ADD CONSTRAINT storage_modes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.user_data(user_id) ON DELETE CASCADE;


--
-- Name: trustpilot_invites trustpilot_invites_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trustpilot_invites
    ADD CONSTRAINT trustpilot_invites_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: user_data_history user_data_history_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_data_history
    ADD CONSTRAINT user_data_history_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: rate_limits; Type: ROW SECURITY; Schema: private; Owner: -
--

ALTER TABLE private.rate_limits ENABLE ROW LEVEL SECURITY;

--
-- Name: stripe_payment_events Apply own payment events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Apply own payment events" ON public.stripe_payment_events FOR UPDATE USING ((( SELECT auth.uid() AS uid) = user_id)) WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));


--
-- Name: stripe_ledger_events Apply own stripe ledger events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Apply own stripe ledger events" ON public.stripe_ledger_events FOR UPDATE USING ((( SELECT auth.uid() AS uid) = user_id)) WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));


--
-- Name: zettle_ledger_events Apply own zettle ledger events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Apply own zettle ledger events" ON public.zettle_ledger_events FOR UPDATE USING ((( SELECT auth.uid() AS uid) = user_id)) WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));


--
-- Name: user_data Delete own user data; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Delete own user data" ON public.user_data FOR DELETE USING (private.can_write_user_data(user_id));


--
-- Name: company_members Hantera eller lös in medlemskap; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Hantera eller lös in medlemskap" ON public.company_members FOR UPDATE TO authenticated USING (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((lower(invited_email) = lower((( SELECT auth.jwt() AS jwt) ->> 'email'::text))) AND (status = 'pending'::text) AND (expires_at > now())))) WITH CHECK (((owner_user_id = ( SELECT auth.uid() AS uid)) OR ((lower(invited_email) = lower((( SELECT auth.jwt() AS jwt) ->> 'email'::text))) AND (member_user_id = ( SELECT auth.uid() AS uid)) AND (status = 'active'::text) AND (role = private.stored_member_role(id)))));


--
-- Name: inbox_items Hämta från företagets inkorg; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Hämta från företagets inkorg" ON public.inbox_items FOR UPDATE TO authenticated USING (((owner_user_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM public.company_members m
  WHERE ((m.member_user_id = ( SELECT auth.uid() AS uid)) AND (m.owner_user_id = inbox_items.owner_user_id) AND (m.company_id = inbox_items.company_id) AND (m.status = 'active'::text) AND (m.role = 'editor'::text) AND ((private.member_page_level(m.page_access, 'expenses'::text, m.role) = 'edit'::text) OR (private.member_page_level(m.page_access, 'review'::text, m.role) = 'edit'::text))))))) WITH CHECK (((owner_user_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM public.company_members m
  WHERE ((m.member_user_id = ( SELECT auth.uid() AS uid)) AND (m.owner_user_id = inbox_items.owner_user_id) AND (m.company_id = inbox_items.company_id) AND (m.status = 'active'::text) AND (m.role = 'editor'::text) AND ((private.member_page_level(m.page_access, 'expenses'::text, m.role) = 'edit'::text) OR (private.member_page_level(m.page_access, 'review'::text, m.role) = 'edit'::text)))))));


--
-- Name: user_data Insert own user data; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Insert own user data" ON public.user_data FOR INSERT WITH CHECK (private.can_write_user_data(user_id));


--
-- Name: audit_log Logga egen händelse; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Logga egen händelse" ON public.audit_log FOR INSERT TO authenticated WITH CHECK (((actor_user_id = ( SELECT auth.uid() AS uid)) AND (lower(actor_email) = lower((( SELECT auth.jwt() AS jwt) ->> 'email'::text))) AND ((owner_user_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.member_user_id = ( SELECT auth.uid() AS uid)) AND (cm.owner_user_id = audit_log.owner_user_id) AND (cm.company_id = audit_log.company_id) AND (cm.status = 'active'::text)))))));


--
-- Name: login_events Logga egen inloggning; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Logga egen inloggning" ON public.login_events FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));


--
-- Name: storage_modes Läs eget läge; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Läs eget läge" ON public.storage_modes FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));


--
-- Name: companies Läs egna företag; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Läs egna företag" ON public.companies FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_user_id));


--
-- Name: company_records Läs egna företags poster; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Läs egna företags poster" ON public.company_records FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.companies c
  WHERE ((c.id = company_records.company_id) AND (c.owner_user_id = ( SELECT auth.uid() AS uid))))));


--
-- Name: inbox_items Läs företagets inkorg; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Läs företagets inkorg" ON public.inbox_items FOR SELECT TO authenticated USING (((owner_user_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM public.company_members m
  WHERE ((m.member_user_id = ( SELECT auth.uid() AS uid)) AND (m.owner_user_id = inbox_items.owner_user_id) AND (m.company_id = inbox_items.company_id) AND (m.status = 'active'::text) AND ((private.member_page_level(m.page_access, 'expenses'::text, m.role) <> 'none'::text) OR (private.member_page_level(m.page_access, 'review'::text, m.role) <> 'none'::text)))))));


--
-- Name: login_events Se egna inloggningar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Se egna inloggningar" ON public.login_events FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));


--
-- Name: company_members Se egna medlemskapsrader; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Se egna medlemskapsrader" ON public.company_members FOR SELECT TO authenticated USING (((( SELECT auth.uid() AS uid) = owner_user_id) OR (( SELECT auth.uid() AS uid) = member_user_id) OR (lower(invited_email) = lower((( SELECT auth.jwt() AS jwt) ->> 'email'::text)))));


--
-- Name: audit_log Se händelselogg för egna/delade företag; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Se händelselogg för egna/delade företag" ON public.audit_log FOR SELECT TO authenticated USING (((( SELECT auth.uid() AS uid) = owner_user_id) OR (EXISTS ( SELECT 1
   FROM public.company_members cm
  WHERE ((cm.member_user_id = ( SELECT auth.uid() AS uid)) AND (cm.owner_user_id = audit_log.owner_user_id) AND (cm.company_id = audit_log.company_id) AND (cm.status = 'active'::text))))));


--
-- Name: stripe_payment_events Select own payment events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Select own payment events" ON public.stripe_payment_events FOR SELECT USING ((( SELECT auth.uid() AS uid) = user_id));


--
-- Name: stripe_ledger_events Select own stripe ledger events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Select own stripe ledger events" ON public.stripe_ledger_events FOR SELECT USING ((( SELECT auth.uid() AS uid) = user_id));


--
-- Name: subscriptions Select own subscription; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Select own subscription" ON public.subscriptions FOR SELECT USING ((( SELECT auth.uid() AS uid) = user_id));


--
-- Name: user_data Select own user data; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Select own user data" ON public.user_data FOR SELECT USING ((( SELECT auth.uid() AS uid) = user_id));


--
-- Name: zettle_ledger_events Select own zettle ledger events; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Select own zettle ledger events" ON public.zettle_ledger_events FOR SELECT USING ((( SELECT auth.uid() AS uid) = user_id));


--
-- Name: companies Tvåfaktor krävs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Tvåfaktor krävs" ON public.companies AS RESTRICTIVE TO authenticated USING (( SELECT private.mfa_ok() AS mfa_ok));


--
-- Name: company_members Tvåfaktor krävs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Tvåfaktor krävs" ON public.company_members AS RESTRICTIVE TO authenticated USING (( SELECT private.mfa_ok() AS mfa_ok)) WITH CHECK (( SELECT private.mfa_ok() AS mfa_ok));


--
-- Name: company_records Tvåfaktor krävs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Tvåfaktor krävs" ON public.company_records AS RESTRICTIVE TO authenticated USING (( SELECT private.mfa_ok() AS mfa_ok));


--
-- Name: user_data Tvåfaktor krävs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Tvåfaktor krävs" ON public.user_data AS RESTRICTIVE TO authenticated USING (( SELECT private.mfa_ok() AS mfa_ok)) WITH CHECK (( SELECT private.mfa_ok() AS mfa_ok));


--
-- Name: user_data Update own user data; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Update own user data" ON public.user_data FOR UPDATE USING ((( SELECT auth.uid() AS uid) = user_id)) WITH CHECK (private.can_write_user_data(user_id));


--
-- Name: audit_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

--
-- Name: companies; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;

--
-- Name: company_members; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.company_members ENABLE ROW LEVEL SECURITY;

--
-- Name: company_records; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.company_records ENABLE ROW LEVEL SECURITY;

--
-- Name: contact_messages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;

--
-- Name: cron_progress; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cron_progress ENABLE ROW LEVEL SECURITY;

--
-- Name: email_senders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.email_senders ENABLE ROW LEVEL SECURITY;

--
-- Name: inbox_addresses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inbox_addresses ENABLE ROW LEVEL SECURITY;

--
-- Name: inbox_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inbox_items ENABLE ROW LEVEL SECURITY;

--
-- Name: login_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.login_events ENABLE ROW LEVEL SECURITY;

--
-- Name: onboarding_emails; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.onboarding_emails ENABLE ROW LEVEL SECURITY;

--
-- Name: security_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;

--
-- Name: status_checks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.status_checks ENABLE ROW LEVEL SECURITY;

--
-- Name: status_daily; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.status_daily ENABLE ROW LEVEL SECURITY;

--
-- Name: status_incidents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.status_incidents ENABLE ROW LEVEL SECURITY;

--
-- Name: storage_modes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.storage_modes ENABLE ROW LEVEL SECURITY;

--
-- Name: stripe_ledger_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.stripe_ledger_events ENABLE ROW LEVEL SECURITY;

--
-- Name: stripe_payment_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.stripe_payment_events ENABLE ROW LEVEL SECURITY;

--
-- Name: subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: system_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.system_events ENABLE ROW LEVEL SECURITY;

--
-- Name: trustpilot_invites; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.trustpilot_invites ENABLE ROW LEVEL SECURITY;

--
-- Name: user_data; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_data ENABLE ROW LEVEL SECURITY;

--
-- Name: user_data_history; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_data_history ENABLE ROW LEVEL SECURITY;

--
-- Name: zettle_ledger_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.zettle_ledger_events ENABLE ROW LEVEL SECURITY;

--
-- Name: company_members Ägare skapar inbjudan; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Ägare skapar inbjudan" ON public.company_members FOR INSERT TO authenticated WITH CHECK (((owner_user_id = ( SELECT auth.uid() AS uid)) AND (status = 'pending'::text) AND (member_user_id IS NULL) AND private.can_write_user_data(( SELECT auth.uid() AS uid)) AND private.owner_has_company(( SELECT auth.uid() AS uid), company_id) AND
CASE
    WHEN is_accountant THEN (private.count_open_seats(( SELECT auth.uid() AS uid), company_id, true) < 2)
    ELSE (private.count_open_seats(( SELECT auth.uid() AS uid), company_id, false) < private.invite_limit(( SELECT auth.uid() AS uid), company_id))
END));


--
-- Name: company_members Ägare tar bort återkallad inbjudan; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Ägare tar bort återkallad inbjudan" ON public.company_members FOR DELETE TO authenticated USING (((owner_user_id = ( SELECT auth.uid() AS uid)) AND (status = 'revoked'::text)));


--
-- Name: SCHEMA private; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA private TO authenticated;
GRANT USAGE ON SCHEMA private TO supabase_auth_admin;


--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION apply_keyed_patch(p_current jsonb, p_upsert jsonb, p_remove jsonb, p_prepend boolean, p_key text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.apply_keyed_patch(p_current jsonb, p_upsert jsonb, p_remove jsonb, p_prepend boolean, p_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.apply_keyed_patch(p_current jsonb, p_upsert jsonb, p_remove jsonb, p_prepend boolean, p_key text) TO authenticated;


--
-- Name: FUNCTION apply_ops_to_tables(p_user uuid, p_ops jsonb); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.apply_ops_to_tables(p_user uuid, p_ops jsonb) FROM PUBLIC;


--
-- Name: FUNCTION can_write_user_data(target_user_id uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.can_write_user_data(target_user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.can_write_user_data(target_user_id uuid) TO authenticated;
GRANT ALL ON FUNCTION private.can_write_user_data(target_user_id uuid) TO service_role;


--
-- Name: FUNCTION canonical_company(p_company jsonb); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.canonical_company(p_company jsonb) FROM PUBLIC;


--
-- Name: FUNCTION company_fingerprint_blob(p_company jsonb); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.company_fingerprint_blob(p_company jsonb) FROM PUBLIC;


--
-- Name: FUNCTION company_fingerprint_tables(p_company uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.company_fingerprint_tables(p_company uuid) FROM PUBLIC;


--
-- Name: FUNCTION company_from_tables(p_company uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.company_from_tables(p_company uuid) FROM PUBLIC;


--
-- Name: FUNCTION company_payload(p_company uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.company_payload(p_company uuid) FROM PUBLIC;


--
-- Name: FUNCTION company_payload(p_company uuid, p_kinds text[]); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.company_payload(p_company uuid, p_kinds text[]) FROM PUBLIC;


--
-- Name: FUNCTION count_open_invites(target_owner uuid, target_company text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.count_open_invites(target_owner uuid, target_company text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.count_open_invites(target_owner uuid, target_company text) TO authenticated;


--
-- Name: FUNCTION count_open_seats(target_owner uuid, target_company text, accountant boolean); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.count_open_seats(target_owner uuid, target_company text, accountant boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION private.count_open_seats(target_owner uuid, target_company text, accountant boolean) TO authenticated;


--
-- Name: FUNCTION guard_company_connections(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.guard_company_connections() FROM PUBLIC;


--
-- Name: FUNCTION guard_company_members(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.guard_company_members() FROM PUBLIC;


--
-- Name: FUNCTION guard_stripe_ledger_event(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.guard_stripe_ledger_event() FROM PUBLIC;


--
-- Name: FUNCTION guard_stripe_payment_event(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.guard_stripe_payment_event() FROM PUBLIC;


--
-- Name: FUNCTION guard_tables_only(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.guard_tables_only() FROM PUBLIC;


--
-- Name: FUNCTION guard_user_data_connections(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.guard_user_data_connections() FROM PUBLIC;


--
-- Name: FUNCTION guard_verification_records(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.guard_verification_records() FROM PUBLIC;


--
-- Name: FUNCTION guard_zettle_ledger_event(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.guard_zettle_ledger_event() FROM PUBLIC;


--
-- Name: FUNCTION in_tables_mode(p_user uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.in_tables_mode(p_user uuid) FROM PUBLIC;


--
-- Name: FUNCTION invite_limit(target_owner uuid, target_company text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.invite_limit(target_owner uuid, target_company text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.invite_limit(target_owner uuid, target_company text) TO authenticated;


--
-- Name: FUNCTION keep_user_data_before_shrink(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.keep_user_data_before_shrink() FROM PUBLIC;


--
-- Name: FUNCTION member_page_level(p_access jsonb, p_page text, p_role text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.member_page_level(p_access jsonb, p_page text, p_role text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.member_page_level(p_access jsonb, p_page text, p_role text) TO authenticated;


--
-- Name: FUNCTION mfa_ok(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.mfa_ok() FROM PUBLIC;
GRANT ALL ON FUNCTION private.mfa_ok() TO authenticated;


--
-- Name: FUNCTION new_owner_tables_mode(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.new_owner_tables_mode() FROM PUBLIC;


--
-- Name: FUNCTION owner_has_company(target_owner uuid, target_company text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.owner_has_company(target_owner uuid, target_company text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.owner_has_company(target_owner uuid, target_company text) TO authenticated;


--
-- Name: FUNCTION patch_company_records(p_company uuid, p_kind text, p_upsert jsonb, p_remove jsonb, p_prepend boolean); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.patch_company_records(p_company uuid, p_kind text, p_upsert jsonb, p_remove jsonb, p_prepend boolean) FROM PUBLIC;


--
-- Name: FUNCTION pin_connections(p_new jsonb, p_old jsonb); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.pin_connections(p_new jsonb, p_old jsonb) FROM PUBLIC;


--
-- Name: FUNCTION protect_uf_flag(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.protect_uf_flag() FROM PUBLIC;
GRANT ALL ON FUNCTION private.protect_uf_flag() TO supabase_auth_admin;


--
-- Name: FUNCTION refresh_company_row(p_user uuid, p_key text, p_new jsonb); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.refresh_company_row(p_user uuid, p_key text, p_new jsonb) FROM PUBLIC;


--
-- Name: FUNCTION storage_mode(p_user uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.storage_mode(p_user uuid) FROM PUBLIC;


--
-- Name: FUNCTION stored_member_role(target_id uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.stored_member_role(target_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.stored_member_role(target_id uuid) TO authenticated;


--
-- Name: FUNCTION sync_companies(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.sync_companies() FROM PUBLIC;


--
-- Name: FUNCTION sync_companies_by_compare(p_user uuid, p_new_state jsonb, p_old_state jsonb, p_keys text[]); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.sync_companies_by_compare(p_user uuid, p_new_state jsonb, p_old_state jsonb, p_keys text[]) FROM PUBLIC;


--
-- Name: FUNCTION sync_companies_from_ops(p_user uuid, p_ops jsonb, p_new_state jsonb, p_old_state jsonb); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.sync_companies_from_ops(p_user uuid, p_ops jsonb, p_new_state jsonb, p_old_state jsonb) FROM PUBLIC;


--
-- Name: FUNCTION sync_company(p_user uuid, p_key text, p_new jsonb, p_old jsonb); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.sync_company(p_user uuid, p_key text, p_new jsonb, p_old jsonb) FROM PUBLIC;


--
-- Name: FUNCTION sync_company_records(p_company uuid, p_kind text, p_list jsonb); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.sync_company_records(p_company uuid, p_kind text, p_list jsonb) FROM PUBLIC;


--
-- Name: FUNCTION admin_db_stats(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_db_stats() FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_db_stats() TO service_role;


--
-- Name: FUNCTION apply_user_data_delta(p_expected_updated_at timestamp with time zone, p_ops jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.apply_user_data_delta(p_expected_updated_at timestamp with time zone, p_ops jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.apply_user_data_delta(p_expected_updated_at timestamp with time zone, p_ops jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.apply_user_data_delta(p_expected_updated_at timestamp with time zone, p_ops jsonb) TO service_role;


--
-- Name: TABLE company_records; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.company_records TO service_role;
GRANT SELECT ON TABLE public.company_records TO authenticated;


--
-- Name: FUNCTION backup_company_records_page(p_after_company uuid, p_after_kind text, p_after_id text, p_limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.backup_company_records_page(p_after_company uuid, p_after_kind text, p_after_id text, p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.backup_company_records_page(p_after_company uuid, p_after_kind text, p_after_id text, p_limit integer) TO service_role;


--
-- Name: FUNCTION claim_stripe_payment_event(p_event_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.claim_stripe_payment_event(p_event_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.claim_stripe_payment_event(p_event_id text) TO authenticated;
GRANT ALL ON FUNCTION public.claim_stripe_payment_event(p_event_id text) TO service_role;


--
-- Name: FUNCTION companies_mismatch(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.companies_mismatch() FROM PUBLIC;
GRANT ALL ON FUNCTION public.companies_mismatch() TO service_role;


--
-- Name: FUNCTION companies_mismatch_for(p_owner uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.companies_mismatch_for(p_owner uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.companies_mismatch_for(p_owner uuid) TO service_role;


--
-- Name: FUNCTION companies_owners_to_check(p_since timestamp with time zone, p_after uuid, p_limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.companies_owners_to_check(p_since timestamp with time zone, p_after uuid, p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.companies_owners_to_check(p_since timestamp with time zone, p_after uuid, p_limit integer) TO service_role;


--
-- Name: FUNCTION companies_resync(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.companies_resync() FROM PUBLIC;
GRANT ALL ON FUNCTION public.companies_resync() TO service_role;


--
-- Name: FUNCTION companies_resync_for(p_owner uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.companies_resync_for(p_owner uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.companies_resync_for(p_owner uuid) TO service_role;


--
-- Name: FUNCTION cron_reminder_page(p_after uuid, p_limit integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cron_reminder_page(p_after uuid, p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cron_reminder_page(p_after uuid, p_limit integer) TO service_role;


--
-- Name: FUNCTION has_paid_access(target_user_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_paid_access(target_user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_paid_access(target_user_id uuid) TO service_role;


--
-- Name: FUNCTION hit_rate_limit(p_key text, p_max integer, p_window_seconds integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hit_rate_limit(p_key text, p_max integer, p_window_seconds integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hit_rate_limit(p_key text, p_max integer, p_window_seconds integer) TO service_role;


--
-- Name: FUNCTION load_companies(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.load_companies() FROM PUBLIC;
GRANT ALL ON FUNCTION public.load_companies() TO authenticated;
GRANT ALL ON FUNCTION public.load_companies() TO service_role;


--
-- Name: FUNCTION rebuild_blob_from_tables(p_owner uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rebuild_blob_from_tables(p_owner uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rebuild_blob_from_tables(p_owner uuid) TO service_role;


--
-- Name: FUNCTION rls_auto_enable(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC;
GRANT ALL ON FUNCTION public.rls_auto_enable() TO service_role;


--
-- Name: FUNCTION save_company_changes(p_ops jsonb, p_expected jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.save_company_changes(p_ops jsonb, p_expected jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.save_company_changes(p_ops jsonb, p_expected jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.save_company_changes(p_ops jsonb, p_expected jsonb) TO service_role;


--
-- Name: FUNCTION server_apply_company_ops(p_owner uuid, p_key text, p_expected_updated_at timestamp with time zone, p_ops jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.server_apply_company_ops(p_owner uuid, p_key text, p_expected_updated_at timestamp with time zone, p_ops jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.server_apply_company_ops(p_owner uuid, p_key text, p_expected_updated_at timestamp with time zone, p_ops jsonb) TO service_role;


--
-- Name: FUNCTION server_read_companies(p_owner uuid, p_kinds text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.server_read_companies(p_owner uuid, p_kinds text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.server_read_companies(p_owner uuid, p_kinds text[]) TO service_role;


--
-- Name: FUNCTION server_read_company(p_owner uuid, p_company text, p_kinds text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.server_read_company(p_owner uuid, p_company text, p_kinds text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.server_read_company(p_owner uuid, p_company text, p_kinds text[]) TO service_role;


--
-- Name: FUNCTION set_company_field(p_user_id uuid, p_company_id text, p_field text, p_value jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_company_field(p_user_id uuid, p_company_id text, p_field text, p_value jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_company_field(p_user_id uuid, p_company_id text, p_field text, p_value jsonb) TO service_role;


--
-- Name: FUNCTION set_company_stripe_account(p_user_id uuid, p_company_id text, p_stripe_account_id text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_company_stripe_account(p_user_id uuid, p_company_id text, p_stripe_account_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_company_stripe_account(p_user_id uuid, p_company_id text, p_stripe_account_id text) TO service_role;


--
-- Name: FUNCTION set_company_zettle_tokens(p_user_id uuid, p_company_id text, p_access_token text, p_refresh_token text, p_expires_at timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_company_zettle_tokens(p_user_id uuid, p_company_id text, p_access_token text, p_refresh_token text, p_expires_at timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_company_zettle_tokens(p_user_id uuid, p_company_id text, p_access_token text, p_refresh_token text, p_expires_at timestamp with time zone) TO service_role;


--
-- Name: FUNCTION set_updated_at(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_updated_at() TO service_role;


--
-- Name: FUNCTION status_record(p_component text, p_status text, p_ms integer, p_note text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.status_record(p_component text, p_status text, p_ms integer, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.status_record(p_component text, p_status text, p_ms integer, p_note text) TO service_role;


--
-- Name: TABLE audit_log; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.audit_log TO anon;
GRANT ALL ON TABLE public.audit_log TO authenticated;
GRANT ALL ON TABLE public.audit_log TO service_role;


--
-- Name: TABLE companies; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.companies TO service_role;
GRANT SELECT ON TABLE public.companies TO authenticated;


--
-- Name: TABLE company_members; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.company_members TO anon;
GRANT ALL ON TABLE public.company_members TO authenticated;
GRANT ALL ON TABLE public.company_members TO service_role;


--
-- Name: TABLE contact_messages; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.contact_messages TO anon;
GRANT ALL ON TABLE public.contact_messages TO authenticated;
GRANT ALL ON TABLE public.contact_messages TO service_role;


--
-- Name: TABLE cron_progress; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cron_progress TO anon;
GRANT ALL ON TABLE public.cron_progress TO authenticated;
GRANT ALL ON TABLE public.cron_progress TO service_role;


--
-- Name: TABLE email_senders; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.email_senders TO anon;
GRANT ALL ON TABLE public.email_senders TO authenticated;
GRANT ALL ON TABLE public.email_senders TO service_role;


--
-- Name: TABLE inbox_addresses; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.inbox_addresses TO anon;
GRANT ALL ON TABLE public.inbox_addresses TO authenticated;
GRANT ALL ON TABLE public.inbox_addresses TO service_role;


--
-- Name: TABLE inbox_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.inbox_items TO anon;
GRANT ALL ON TABLE public.inbox_items TO authenticated;
GRANT ALL ON TABLE public.inbox_items TO service_role;


--
-- Name: TABLE login_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.login_events TO anon;
GRANT ALL ON TABLE public.login_events TO authenticated;
GRANT ALL ON TABLE public.login_events TO service_role;


--
-- Name: TABLE onboarding_emails; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.onboarding_emails TO service_role;


--
-- Name: TABLE security_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.security_events TO anon;
GRANT ALL ON TABLE public.security_events TO authenticated;
GRANT ALL ON TABLE public.security_events TO service_role;


--
-- Name: TABLE status_checks; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.status_checks TO anon;
GRANT ALL ON TABLE public.status_checks TO authenticated;
GRANT ALL ON TABLE public.status_checks TO service_role;


--
-- Name: SEQUENCE status_checks_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.status_checks_id_seq TO anon;
GRANT ALL ON SEQUENCE public.status_checks_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.status_checks_id_seq TO service_role;


--
-- Name: TABLE status_daily; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.status_daily TO anon;
GRANT ALL ON TABLE public.status_daily TO authenticated;
GRANT ALL ON TABLE public.status_daily TO service_role;


--
-- Name: TABLE status_incidents; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.status_incidents TO anon;
GRANT ALL ON TABLE public.status_incidents TO authenticated;
GRANT ALL ON TABLE public.status_incidents TO service_role;


--
-- Name: TABLE storage_modes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.storage_modes TO service_role;
GRANT SELECT ON TABLE public.storage_modes TO authenticated;


--
-- Name: TABLE stripe_ledger_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.stripe_ledger_events TO anon;
GRANT ALL ON TABLE public.stripe_ledger_events TO authenticated;
GRANT ALL ON TABLE public.stripe_ledger_events TO service_role;


--
-- Name: TABLE stripe_payment_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.stripe_payment_events TO anon;
GRANT ALL ON TABLE public.stripe_payment_events TO authenticated;
GRANT ALL ON TABLE public.stripe_payment_events TO service_role;


--
-- Name: TABLE subscriptions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.subscriptions TO authenticated;
GRANT ALL ON TABLE public.subscriptions TO service_role;


--
-- Name: TABLE system_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.system_events TO anon;
GRANT ALL ON TABLE public.system_events TO authenticated;
GRANT ALL ON TABLE public.system_events TO service_role;


--
-- Name: TABLE trustpilot_invites; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.trustpilot_invites TO service_role;


--
-- Name: TABLE user_data; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.user_data TO authenticated;
GRANT ALL ON TABLE public.user_data TO service_role;


--
-- Name: TABLE user_data_history; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.user_data_history TO service_role;


--
-- Name: SEQUENCE user_data_history_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.user_data_history_id_seq TO anon;
GRANT ALL ON SEQUENCE public.user_data_history_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.user_data_history_id_seq TO service_role;


--
-- Name: TABLE zettle_ledger_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.zettle_ledger_events TO anon;
GRANT ALL ON TABLE public.zettle_ledger_events TO authenticated;
GRANT ALL ON TABLE public.zettle_ledger_events TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--

\unrestrict OPOirVkXxw2efHSGcAjZIbegExTtmwAcu8GrHhvfKe8FJgOGpmdODNzu9Pi5wdz

