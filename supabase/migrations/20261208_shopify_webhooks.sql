-- Shopify (2026-12-08): när butikens webhooks (orders/paid, refunds/create,
-- app/uninstalled) är registrerade, så att ordrar kommer in direkt i stället
-- för en gång om dagen. Utan kolumnen fungerar allt ändå, men registreringen
-- provas då vid varje hämtning.
ALTER TABLE public.shopify_connections
  ADD COLUMN IF NOT EXISTS webhooks_at timestamptz;
