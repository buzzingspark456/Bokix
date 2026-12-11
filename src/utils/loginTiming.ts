// Hur lång tid inloggningen tar, steg för steg: från knapptrycket till att
// appen syns. Tar den längre än SLOW_MS skickas uppdelningen till
// /api/client-error (source 'login_timing') och syns som login_slow i
// /internal. Bara tider i millisekunder, aldrig e-post eller annat.
//
// Stegen: click (knappen), captcha (robotkontrollen klar), auth (Supabase
// svarat), shown (appen ritad). Saknas click (sessionen fanns redan) mäts
// ingenting.
import { postClientReport } from './errorReporting.js';

const SLOW_MS = 4000;
type LoginMarks = { method: string; click: number; captcha?: number; auth?: number; [step: string]: number | string | undefined };

let marks: LoginMarks | null = null;

export function markLoginStart(method: string = 'password'): void {
  marks = { method, click: performance.now() };
}

export function markLoginStep(step: 'captcha' | 'auth' | string): void {
  if (marks && marks[step] == null) marks[step] = performance.now();
}

/** Försöket misslyckades eller avbröts: glöm starttiden, annars räknas
 * väntan fram till nästa inloggning (registrering, återställning) med. */
export function cancelLoginTiming(): void {
  marks = null;
}

/** Appen syns: räkna ihop och skicka om det var långsamt. Körs en gång per inloggning. */
export function finishLoginTiming(): void {
  if (!marks) return;
  const m = marks;
  marks = null;
  // Supabase svarade aldrig på just det här försöket: inloggningen kom
  // någon annan väg, och tiden säger ingenting.
  if (m.auth == null) return;
  // Efter nästa ritning, så att tiden räknar med att appen faktiskt syns.
  requestAnimationFrame(() => setTimeout(() => {
    const shown = performance.now();
    const total = Math.round(shown - m.click);
    const at = (k: string) => m[k] as number | undefined;
    const step = (to: string, from: string) => (at(to) != null && at(from) != null ? Math.round((at(to) as number) - (at(from) as number)) : null);
    const summary = {
      method: m.method,
      total,
      captcha: step('captcha', 'click'),
      auth: step('auth', m.captcha != null ? 'captcha' : 'click'),
      data: m.auth != null ? Math.round(shown - m.auth) : null,
    };
    if (import.meta.env.DEV) console.info('[inloggning]', summary);
    if (total < SLOW_MS) return;
    // Kontot tar servern ur inloggningen, inte ur rapporten (api/client-error.js).
    postClientReport({ source: 'login_timing', summary }).catch(() => {});
  }, 0));
}
