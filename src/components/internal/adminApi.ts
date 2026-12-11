import { supabase } from '../../supabaseClient';

// ── Tunn klient mot api/admin/index.js ──────────────────────────────────
// Hämtar ALLTID en färsk access_token direkt före anropet (inte cachat)
// — samma försiktighet som resten av appens Stripe-/reauth-anrop redan
// har, en session kan hunnit förnyas eller gå ut mellan sidladdning och
// knapptryck.
async function authHeader() {
  const { data: { session } = {} as { session: null } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Ingen aktiv session.');
  return { Authorization: `Bearer ${session.access_token}` };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function handleResponse(response: Response): Promise<any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let payload: any = {};
  try { payload = await response.json(); } catch { /* tomt svar */ }
  if (!response.ok) throw new Error(payload?.error || `Admin API-fel (${response.status})`);
  return payload;
}

export async function adminGet(params: Record<string, string>) {
  const headers = await authHeader();
  const query = new URLSearchParams(params).toString();
  // no-store: webbläsaren får aldrig svara med ett gammalt svar.
  const response = await fetch(`/api/admin?${query}`, { headers, cache: 'no-store' });
  return handleResponse(response);
}

export async function adminPost(body: Record<string, unknown>) {
  const headers = await authHeader();
  const response = await fetch('/api/admin', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return handleResponse(response);
}
