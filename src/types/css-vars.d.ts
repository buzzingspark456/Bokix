// CSS-variabler i style (2026-12-12). Marknadssidorna styr animationer med
// egna variabler, t.ex. style={{ '--d': '0.4s' }}, som webbläsaren och
// React tar emot som vanligt. Reacts typer känner bara till vanliga
// egenskaper, så här tillåts även namn som börjar med "--". Bara typer.
import 'react';

declare module 'react' {
  interface CSSProperties {
    [variable: `--${string}`]: string | number | undefined;
  }
}
