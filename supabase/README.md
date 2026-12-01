# Supabase migrations

Databasmigreringar ska köras i ordning och innan ny serverkod distribueras.

## Produktion

1. Installera och logga in i Supabase CLI.
2. Kontrollera att projektet är länkat:
   `supabase status`
3. Tillämpa en migrationsfil först:
   `npm run db:push`
4. Verifiera i Supabase att RPC-funktionerna och triggerna finns.
5. Distribuera först därefter den nya applikationen.

Migrationsfilen `20261201_security_fixes.sql` skyddar:

- Objektsfälten i Stripe-betalningshändelser.
- Objektsfälten i Stripe-ledgerhändelser.
- Objektsfälten i Zettle-ledgerhändelser.
- Replay-skydd för Stripe-betalningar via `claim_stripe_payment_event`.

## Återställningskontroll

`npm run db:verify` verifierar den senaste krypterade databasdumpen lokalt.
Det är en integritetskontroll, inte en automatiserad skrivning till produktion.
