-- Zettle: sålda presentkort (2026-12-08). Den del av köpet som är presentkort
-- (products[].type = 'GIFTCARD') sparas för sig och bokförs på 2421 utan moms
-- i stället för som försäljning (src/utils/zettleLedger.js). Kör före push:
-- cronen skriver kolumnen för varje köp.
ALTER TABLE public.zettle_ledger_events
  ADD COLUMN IF NOT EXISTS giftcard_amount numeric NOT NULL DEFAULT 0;
