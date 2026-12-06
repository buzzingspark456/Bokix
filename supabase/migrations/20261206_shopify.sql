-- Shopify (webbshop) 2026-12-06. Butiken kopplas med OAuth från
-- Inställningar → Kopplingar → Shopify (api/shopify/callback.js). Servern
-- hämtar betalningar och återbetalningar en gång om dagen och lägger ett
-- dagsavslut per dag i onslip_ledger_events med source = 'shopify'
-- (api/_shopify.js), där det godkänns i Bank som Onslip och Zettle.
--
-- shopify_connections: åtkomstnyckeln och refresh-nyckeln krypterade med
-- EMAIL_SECRET_KEY. Ingen policy för inloggade: bara servern (service_role).
-- shop är unik, så samma butik inte kan matas in i två företag och
-- bokföras två gånger.

CREATE TABLE IF NOT EXISTS public.shopify_connections (
  user_id uuid NOT NULL,
  company_id text NOT NULL,
  shop text NOT NULL UNIQUE,
  shop_name text,
  timezone text,
  currency text,
  dev_store boolean NOT NULL DEFAULT false,
  access_token text NOT NULL,
  refresh_token text,
  expires_at timestamptz,
  refresh_expires_at timestamptz,
  scope text,
  connected_at timestamptz NOT NULL DEFAULT now(),
  last_synced_at timestamptz,
  last_error text,
  PRIMARY KEY (user_id, company_id)
);

ALTER TABLE public.shopify_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.shopify_connections FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.shopify_connections TO service_role;
