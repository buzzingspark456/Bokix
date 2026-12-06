-- Egen koppling 2026-12-05. Kunden skapar en API-nyckel i Bokix
-- (Inställningar → Kopplingar → Egen koppling) och låter sitt eget system
-- (kassa, webbshop m.m.) skicka dagens försäljning till /api/integration.
-- Raderna hamnar i onslip_ledger_events med source = 'custom' och godkänns
-- i Bank precis som Onslip och Zettle. Inget bokförs automatiskt.
--
-- custom_integration_keys: bara nyckelns SHA-256 sparas, aldrig nyckeln.
-- Ingen policy för inloggade: bara servern (service_role) läser och skriver.

ALTER TABLE public.onslip_ledger_events
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'onslip';

CREATE INDEX IF NOT EXISTS onslip_ledger_events_company_source_pending_idx
  ON public.onslip_ledger_events (company_id, source) WHERE reviewed_at IS NULL;

CREATE TABLE IF NOT EXISTS public.custom_integration_keys (
  user_id uuid NOT NULL,
  company_id text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  key_prefix text NOT NULL,
  system_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  PRIMARY KEY (user_id, company_id)
);

ALTER TABLE public.custom_integration_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.custom_integration_keys FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.custom_integration_keys TO service_role;

-- Samma skydd som förut, nu även för source: inloggade får bara markera
-- ett dagsavslut som granskat.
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
     OR NEW.source IS DISTINCT FROM OLD.source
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
    RAISE EXCEPTION 'Dagsavslutet får inte ändras.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_onslip_ledger_event() FROM PUBLIC, anon, authenticated;
