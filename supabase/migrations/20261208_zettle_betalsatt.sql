-- Zettle: beloppet per betalsätt i ett köp (2026-12-08). Köp med flera
-- betalsätt (kort + kontant m.m.) bokas då i dagsavslutet i stället för
-- för hand. [{ "type": "IZETTLE_CARD", "amount": 120.00 }, ...]
ALTER TABLE public.zettle_ledger_events ADD COLUMN IF NOT EXISTS payments jsonb;
