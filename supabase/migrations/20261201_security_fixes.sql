-- Security fixes: immutable payment ledgers and replay-safe Stripe claims.

CREATE OR REPLACE FUNCTION private.guard_stripe_payment_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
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

REVOKE ALL ON FUNCTION private.guard_stripe_payment_event() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_stripe_payment_event ON public.stripe_payment_events;
CREATE TRIGGER guard_stripe_payment_event
BEFORE UPDATE ON public.stripe_payment_events
FOR EACH ROW EXECUTE FUNCTION private.guard_stripe_payment_event();

CREATE OR REPLACE FUNCTION private.guard_stripe_ledger_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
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

REVOKE ALL ON FUNCTION private.guard_stripe_ledger_event() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_stripe_ledger_event ON public.stripe_ledger_events;
CREATE TRIGGER guard_stripe_ledger_event
BEFORE UPDATE ON public.stripe_ledger_events
FOR EACH ROW EXECUTE FUNCTION private.guard_stripe_ledger_event();

CREATE OR REPLACE FUNCTION private.guard_zettle_ledger_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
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

REVOKE ALL ON FUNCTION private.guard_zettle_ledger_event() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_zettle_ledger_event ON public.zettle_ledger_events;
CREATE TRIGGER guard_zettle_ledger_event
BEFORE UPDATE ON public.zettle_ledger_events
FOR EACH ROW EXECUTE FUNCTION private.guard_zettle_ledger_event();

CREATE OR REPLACE FUNCTION public.claim_stripe_payment_event(p_event_id text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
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

REVOKE ALL ON FUNCTION public.claim_stripe_payment_event(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_stripe_payment_event(text) TO authenticated;
