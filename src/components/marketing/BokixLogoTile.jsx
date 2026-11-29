import React from 'react';

// Bokix B-logga i en ruta som följer temat (2026-11-29): i ljust läge det
// fristående B:et på en ljus ruta (public/bokix-symbol.svg), i mörkt läge B:et
// på den mörkgröna plattan (public/bokix-logo.svg). Fyller sin förälder, som
// bestämmer storlek och rundning. Används i byt-sidans och bankssidans flöden.
const CSS = `
.bx-lt { display: block; width: 100%; height: 100%; border-radius: inherit; overflow: hidden; box-sizing: border-box; background: var(--mkt-card-bg); border: 1.5px solid var(--mkt-card-border); padding: 15%; }
.bx-lt img { display: block; width: 100%; height: 100%; }
.bx-lt .bx-lt-dark { display: none; }
html[data-theme="dark"] .bx-lt { background: transparent; border: none; padding: 0; }
html[data-theme="dark"] .bx-lt .bx-lt-light { display: none; }
html[data-theme="dark"] .bx-lt .bx-lt-dark { display: block; }
`;

export default function BokixLogoTile() {
  return (
    <span className="bx-lt">
      <style>{CSS}</style>
      <img className="bx-lt-light" src="/bokix-symbol.svg" alt="Bokix" width="128" height="128" />
      <img className="bx-lt-dark" src="/bokix-logo.svg" alt="" aria-hidden="true" width="128" height="128" />
    </span>
  );
}
