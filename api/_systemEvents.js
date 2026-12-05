import { createClient } from '@supabase/supabase-js';
import { sendViaResend, hasResendApiKey } from './_resend.js';

// Samma två adresser som får logga in på /internal (api/admin/index.js
// importerar listan härifrån). Larmmejlen går hit.
export const ADMIN_EMAILS = ['alwakiabdullah1@gmail.com', 'abbealwaki08@gmail.com'];

// Händelser som är värda ett mejl direkt. Övriga (t.ex. email_fallback,
// där kunden ändå fick sitt mejl via systemadressen) syns bara i
// Systemstatus.
const ALERT_KINDS = new Set([
  'email_failed',
  'contact_email_failed',
  'client_error',
  'cron_failed',
  'backup_failed',
  'backup_not_configured',
  'status_down',
  'backup_stale',
  'retention_failed',
  'company_mismatch',
  'shadow_read_mismatch',
  'shadow_read_failed',
  'company_read_failed',
  'company_link_broken',
  'vision_quota',
  'bookkeeping_issue',
]);

const ALERT_LABELS = {
  vision_quota: 'Avläsningarna närmar sig månadens tak hos Google Vision',
  bookkeeping_issue: 'Bokföringskontrollen hittade en verifikation som inte stämmer',
  email_failed: 'Ett mejl till en kund gick inte iväg',
  contact_email_failed: 'Kontaktformuläret kunde inte skicka',
  client_error: 'Appen kraschade hos en användare',
  cron_failed: 'Nattkörningen misslyckades',
  backup_failed: 'Säkerhetskopian utanför Supabase misslyckades',
  backup_not_configured: 'Säkerhetskopian utanför Supabase är inte inställd',
  status_down: 'Statussidan: en del av Bokix är nere',
  backup_stale: 'Ingen lyckad säkerhetskopia det senaste dygnet',
  retention_failed: 'Städningen av obetalda konton misslyckades',
  company_mismatch: 'Företagstabellerna stämmer inte med blobben',
  shadow_read_mismatch: 'Skuggläsningen: tabellerna skilde sig från blobben i appen',
  shadow_read_failed: 'Skuggläsningen: appen kunde inte läsa de nya tabellerna',
  company_read_failed: 'Servern kunde inte läsa ett företag ur tabellerna (läste blobben i stället)',
  company_link_broken: 'Ett företag saknar id, eller en inbjuden kommer inte åt sitt företag',
};

// Högst ett larmmejl per sorts händelse och timme, räknat i den delade
// rate limit-tabellen (supabase-2026-10-01-skydd.sql). Går den inte att
// fråga skickas mejlet ändå: hellre ett larm för mycket än inget.
async function alertAllowed(admin, alertKey) {
  try {
    const { data, error } = await admin.rpc('hit_rate_limit', { p_key: `alert:${alertKey}`, p_max: 1, p_window_seconds: 3600 });
    if (error || typeof data !== 'boolean') return true;
    return data;
  } catch {
    return true;
  }
}

async function sendAlert(admin, kind, detail, alertKey) {
  if (!ALERT_KINDS.has(kind) || !hasResendApiKey()) return;
  if (!(await alertAllowed(admin, alertKey || kind))) return;
  const label = ALERT_LABELS[kind] || kind;
  const esc = (s) => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  await sendViaResend({
    from: process.env.EMAIL_FROM || 'Bokix <onboarding@resend.dev>',
    to: ADMIN_EMAILS,
    subject: `Bokix-larm: ${label}`,
    html: `<p><strong>${esc(label)}</strong></p><pre style="white-space:pre-wrap;font-size:13px">${esc(detail)}</pre>`
      + '<p>Fler händelser av samma sort den närmaste timmen loggas i /internal → Systemstatus utan nytt mejl.</p>',
  });
}

// Händelser som admin-panelens Systemstatus visar (tabellen system_events,
// supabase-2026-09-27-admin.sql). Bäst-försök och tyst, precis som
// logSecurityEvent i admin/index.js: ett fel i loggningen eller larmet får
// aldrig ändra svaret på det egentliga anropet. Finns inte tabellen än
// (SQL:en inte körd) händer ingenting.
//
// alertKey: egen larmplats i stället för sorten. Anonyma rapporter från
// webbläsaren får en egen, så att en förfalskad rapport inte tar timmens
// enda larm för samma sort från inloggade (granskningen 2026-10-28).
export async function logSystemEvent(kind, detail, { alertKey } = {}) {
  try {
    const url = process.env.VITE_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return;
    const admin = createClient(url, key);
    const text = detail ? String(detail).slice(0, 1000) : null;
    await admin.from('system_events').insert({ kind, detail: text });
    await sendAlert(admin, kind, text, alertKey);
  } catch {
    // se kommentaren ovan
  }
}
