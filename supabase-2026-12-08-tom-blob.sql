-- Steg 5: blobben töms, bara tabeller (2026-12-08).
--
-- Före: alla ägarkonton i 'tables_only' sedan 2026-11-06 (de två nyaste
-- sedan 2026-12-08), återställning från nattkopian provad 2026-11-07, alla
-- serverdelar läser tabellerna (api/_companyStore.js).
--
-- Den här filen:
--   1. Spärr: skiljer blobben och tabellerna för något konto som inte redan
--      är 'tables_only' avbryts allt och inget ändras.
--   2. Alla konton till 'tables_only', även konton utan läge.
--   3. Varje blobb med företag sparas som fryst kopia i
--      public.user_data_blob_archive (en gång per konto, skrivs aldrig över),
--      sedan töms state.companies. Personliga inställningar (aktivt företag
--      m.m.) står kvar i user_data.
--   4. Nya konton: en ny user_data-rad får 'tables_only' direkt. Har raden
--      företag i blobben (äldre appversion, server) flyttas de till
--      tabellerna och tas bort ur blobben i samma transaktion.
--   5. new_owner_tables_mode ger 'tables_only' i stället för 'tables'.
--
-- Tillbaka för ett konto (blobben byggs ur tabellerna):
--   SELECT public.rebuild_blob_from_tables('<user_id>');
-- Den frysta kopian:
--   SELECT state FROM public.user_data_blob_archive WHERE user_id = '<user_id>';
--
-- Kör hela filen i Supabase → SQL Editor. Den kan köras flera gånger.

CREATE TABLE IF NOT EXISTS public.user_data_blob_archive (
  user_id uuid PRIMARY KEY REFERENCES public.user_data(user_id) ON DELETE CASCADE,
  -- id: nattkopian läser tabellerna sida för sida på id (_offsiteBackup.js).
  id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  state jsonb NOT NULL,
  mode_before text,
  archived_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.user_data_blob_archive ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_data_blob_archive FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.user_data_blob_archive TO service_role;

-- ── 4. Nya konton direkt i tabellerna ───────────────────────────────────
-- Namnet sorterar före sync_companies, så den här körs först: läget är
-- redan 'tables_only' när speglingen körs, och den hoppar då över raden.
CREATE OR REPLACE FUNCTION private.new_user_tables_only()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_key text;
  v_val jsonb;
  v_moved int := 0;
BEGIN
  INSERT INTO public.storage_modes (user_id, mode, note)
  VALUES (NEW.user_id, 'tables_only', 'Nytt konto, bara tabeller (2026-12-08)')
  ON CONFLICT (user_id) DO UPDATE SET mode = 'tables_only', switched_at = now();

  IF jsonb_typeof(NEW.state -> 'companies') = 'object' THEN
    FOR v_key, v_val IN SELECT key, value FROM jsonb_each(NEW.state -> 'companies') LOOP
      IF jsonb_typeof(v_val) = 'object' AND NOT (v_val ? '__shared') THEN
        PERFORM private.sync_company(NEW.user_id, v_key, v_val, NULL);
        v_moved := v_moved + 1;
      END IF;
    END LOOP;
  END IF;

  IF jsonb_typeof(NEW.state -> 'companies') = 'object' AND NEW.state -> 'companies' <> '{}'::jsonb THEN
    PERFORM set_config('bokix.rebuild_blob', NEW.user_id::text, true);
    UPDATE public.user_data SET state = jsonb_set(state, '{companies}', '{}'::jsonb) WHERE user_id = NEW.user_id;
    PERFORM set_config('bokix.rebuild_blob', '', true);
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION private.new_user_tables_only() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS new_user_tables_only ON public.user_data;
CREATE TRIGGER new_user_tables_only
  AFTER INSERT ON public.user_data
  FOR EACH ROW EXECUTE FUNCTION private.new_user_tables_only();

-- ── 5. Företag som skapas utan läge: också 'tables_only' ────────────────
CREATE OR REPLACE FUNCTION private.new_owner_tables_mode()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.owner_user_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.user_data WHERE user_id = NEW.owner_user_id) THEN
    INSERT INTO public.storage_modes (user_id, mode, note)
    VALUES (NEW.owner_user_id, 'tables_only', 'Nytt företag, bara tabeller (2026-12-08)')
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$;

-- ── 1–3. Befintliga konton ──────────────────────────────────────────────
DO $$
DECLARE
  v_diff int;
  v_row record;
  v_emptied int := 0;
  v_moved int;
  v_added int;
BEGIN
  SELECT count(*) INTO v_diff FROM public.companies_mismatch() m
  WHERE private.storage_mode(m.owner_user_id) <> 'tables_only';
  IF v_diff > 0 THEN
    RAISE EXCEPTION 'Avbrutet: % skillnader mellan blobben och tabellerna. Inget ändrat.', v_diff;
  END IF;

  -- Den frysta kopian före allt annat, med läget kontot hade.
  INSERT INTO public.user_data_blob_archive (user_id, state, mode_before)
  SELECT d.user_id, d.state, private.storage_mode(d.user_id)
    FROM public.user_data d
   WHERE jsonb_typeof(d.state -> 'companies') = 'object'
     AND d.state -> 'companies' <> '{}'::jsonb
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.storage_modes SET mode = 'tables_only', switched_at = now(),
         note = coalesce(note || ' · ', '') || 'tables_only 2026-12-08'
   WHERE mode <> 'tables_only';
  GET DIAGNOSTICS v_moved = ROW_COUNT;

  INSERT INTO public.storage_modes (user_id, mode, note)
  SELECT d.user_id, 'tables_only', 'tables_only 2026-12-08 (saknade läge)'
    FROM public.user_data d
   WHERE NOT EXISTS (SELECT 1 FROM public.storage_modes s WHERE s.user_id = d.user_id)
  ON CONFLICT (user_id) DO NOTHING;
  GET DIAGNOSTICS v_added = ROW_COUNT;

  FOR v_row IN
    SELECT d.user_id FROM public.user_data d
     WHERE jsonb_typeof(d.state -> 'companies') = 'object'
       AND d.state -> 'companies' <> '{}'::jsonb
       AND EXISTS (SELECT 1 FROM public.user_data_blob_archive a WHERE a.user_id = d.user_id)
  LOOP
    PERFORM set_config('bokix.rebuild_blob', v_row.user_id::text, true);
    UPDATE public.user_data SET state = jsonb_set(state, '{companies}', '{}'::jsonb) WHERE user_id = v_row.user_id;
    v_emptied := v_emptied + 1;
  END LOOP;
  PERFORM set_config('bokix.rebuild_blob', '', true);

  RAISE NOTICE 'Klart: % konton bytte läge, % fick läge, % blobbar tömda (kopia i user_data_blob_archive).', v_moved, v_added, v_emptied;
END;
$$;

-- Efteråt: läget per konto och hur mycket som finns kvar i blobben.
SELECT left(d.user_id::text, 8) AS konto, private.storage_mode(d.user_id) AS mode,
       (SELECT count(*) FROM jsonb_object_keys(coalesce(d.state -> 'companies', '{}'::jsonb))) AS foretag_i_blobben,
       (SELECT count(*) FROM public.companies c WHERE c.owner_user_id = d.user_id AND c.deleted_at IS NULL) AS foretag_i_tabellerna,
       EXISTS (SELECT 1 FROM public.user_data_blob_archive a WHERE a.user_id = d.user_id) AS kopia
FROM public.user_data d
ORDER BY 1;
