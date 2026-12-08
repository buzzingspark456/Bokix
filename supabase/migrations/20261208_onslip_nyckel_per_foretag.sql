-- Onslip i flera företag (2026-12-08). onslip_key var unik i hela tabellen,
-- så samma Onslip-kassa kopplad till två Bokix-företag gav bara dagsavslut i
-- det första; det andra företagets rader hoppades tyst över som dubbletter.
-- Nu är nyckeln unik per konto och företag. Nyckelns format är oförändrat,
-- så redan hämtade dagsavslut hämtas inte en gång till.
--
-- Kör FÖRE push: koden skickar onConflict 'user_id,company_id,onslip_key',
-- som kräver det nya unika indexet.
CREATE UNIQUE INDEX IF NOT EXISTS onslip_ledger_events_company_key_idx
  ON public.onslip_ledger_events (user_id, company_id, onslip_key);

ALTER TABLE public.onslip_ledger_events
  DROP CONSTRAINT IF EXISTS onslip_ledger_events_onslip_key_key;
