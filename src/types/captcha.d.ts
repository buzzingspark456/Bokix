// Robotkontrollernas globala objekt (Cloudflare Turnstile och Google
// reCAPTCHA), som deras skript lägger på window när de laddats.

interface TurnstileRenderOptions {
  sitekey: string;
  appearance?: 'always' | 'execute' | 'interaction-only';
  callback?: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: () => boolean | void;
}

interface TurnstileApi {
  render(container: string | HTMLElement, options: TurnstileRenderOptions): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

interface RecaptchaRenderOptions {
  sitekey: string;
  size?: 'invisible' | 'normal' | 'compact';
  callback?: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: () => void;
}

interface RecaptchaApi {
  ready(cb: () => void): void;
  render(container: string | HTMLElement, options: RecaptchaRenderOptions): number;
  execute(widgetId: number): void;
  reset(widgetId: number): void;
}

interface Window {
  turnstile?: TurnstileApi;
  grecaptcha?: RecaptchaApi;
  __bokixRecaptchaOnLoad?: () => void;
}
