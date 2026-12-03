-- Onslip (kassasystem) 2026-12-03. Kunden skapar en API-nyckel i Onslip
-- Backoffice och klistrar in den i Bokix. Servern hämtar dagsavsluten
-- (Z-rapporterna) en gång om dagen och lägger dem i onslip_ledger_events,
-- där de godkänns i Bank precis som Zettle.
--
-- onslip_connections: nyckeln, krypterad med EMAIL_SECRET_KEY (api/_smtp.js:s
-- encryptSecret). Ingen policy för inloggade: bara servern (service_role)
-- läser och skriver. Klienten får veta om Onslip är kopplat via /api/onslip.

CREATE TABLE IF NOT EXISTS public.onslip_connections (
  user_id uuid NOT NULL,
  company_id text NOT NULL,
  realm text NOT NULL,
  key_id text NOT NULL,
  secret text NOT NULL,
  company_name text,
  connected_at timestamptz NOT NULL DEFAULT now(),
  last_synced_at timestamptz,
  last_error text,
  PRIMARY KEY (user_id, company_id)
);

ALTER TABLE public.onslip_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.onslip_connections FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.onslip_connections TO service_role;

-- Ett dagsavslut per kassa och Z-rapport. onslip_key = realm:kassa:post-id,
-- unik så att cronen kan hämta samma dagar igen utan dubbletter.
-- summary = { vat: [{ rate, gross, net, vat }], payments: [{ method, name, amount }],
--             change, total, returns }
CREATE TABLE IF NOT EXISTS public.onslip_ledger_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  company_id text NOT NULL,
  onslip_key text NOT NULL UNIQUE,
  till_id bigint,
  till_name text,
  batch_id bigint,
  report_id text,
  report_date date NOT NULL,
  start_at timestamptz,
  end_at timestamptz,
  total numeric NOT NULL DEFAULT 0,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  reviewed_at timestamptz,
  verification_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS onslip_ledger_events_company_pending_idx
  ON public.onslip_ledger_events (company_id) WHERE reviewed_at IS NULL;

ALTER TABLE public.onslip_ledger_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Select own onslip ledger events" ON public.onslip_ledger_events;
CREATE POLICY "Select own onslip ledger events" ON public.onslip_ledger_events
  FOR SELECT USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Apply own onslip ledger events" ON public.onslip_ledger_events;
CREATE POLICY "Apply own onslip ledger events" ON public.onslip_ledger_events
  FOR UPDATE USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

REVOKE ALL ON TABLE public.onslip_ledger_events FROM PUBLIC, anon;
GRANT SELECT, UPDATE ON TABLE public.onslip_ledger_events TO authenticated;
GRANT ALL ON TABLE public.onslip_ledger_events TO service_role;

-- Inloggade får bara markera ett dagsavslut som granskat (reviewed_at,
-- verification_id). Allt Onslip skickade står kvar som det kom.
CREATE OR REPLACE FUNCTION private.guard_onslip_ledger_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN NEW;
  END IF;

  IF NEW.onslip_key IS DISTINCT FROM OLD.onslip_key
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.company_id IS DISTINCT FROM OLD.company_id
     OR NEW.till_id IS DISTINCT FROM OLD.till_id
     OR NEW.till_name IS DISTINCT FROM OLD.till_name
     OR NEW.batch_id IS DISTINCT FROM OLD.batch_id
     OR NEW.report_id IS DISTINCT FROM OLD.report_id
     OR NEW.report_date IS DISTINCT FROM OLD.report_date
     OR NEW.start_at IS DISTINCT FROM OLD.start_at
     OR NEW.end_at IS DISTINCT FROM OLD.end_at
     OR NEW.total IS DISTINCT FROM OLD.total
     OR NEW.summary IS DISTINCT FROM OLD.summary
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Onslip-dagsavslutet får inte ändras.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_onslip_ledger_event() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_onslip_ledger_event ON public.onslip_ledger_events;
CREATE TRIGGER guard_onslip_ledger_event
BEFORE UPDATE ON public.onslip_ledger_events
FOR EACH ROW EXECUTE FUNCTION private.guard_onslip_ledger_event();
