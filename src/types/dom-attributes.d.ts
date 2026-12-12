// HTML-attribut som webbläsarna stöder men som Reacts typer saknar (2026-12-12).
// webkitdirectory/directory på <input type="file"> låter användaren välja en
// hel mapp (SieAttachmentsModal). Bara typer.
import 'react';

declare module 'react' {
  interface InputHTMLAttributes<T> {
    webkitdirectory?: string;
    directory?: string;
  }
}
