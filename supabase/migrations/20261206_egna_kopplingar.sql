-- Egna kopplingar 2026-12-06: flera namngivna nycklar per företag (en per
-- kassa, webbshop eller annat system), med beskrivning och på/av.
-- Förut fanns högst en nyckel per företag (primärnyckel user_id, company_id).
--
-- event_scope: ingår i onslip_key för dagsavsluten, så att två kopplingar i
-- samma företag kan skicka samma id utan att tränga undan varandra. Nyckeln
-- som redan fanns får NULL och behåller det gamla formatet
-- (custom:<konto>:<företag>:<id>), så att dagar som skickas om inte dubbleras.
-- Nya kopplingar får sitt eget id som event_scope.
--
-- Fortfarande ingen policy för inloggade: bara servern (service_role).

ALTER TABLE public.custom_integration_keys
  ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS event_scope text;

ALTER TABLE public.custom_integration_keys DROP CONSTRAINT IF EXISTS custom_integration_keys_pkey;
ALTER TABLE public.custom_integration_keys ADD CONSTRAINT custom_integration_keys_pkey PRIMARY KEY (id);

CREATE INDEX IF NOT EXISTS custom_integration_keys_company_idx
  ON public.custom_integration_keys (user_id, company_id);

REVOKE ALL ON TABLE public.custom_integration_keys FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.custom_integration_keys TO service_role;
