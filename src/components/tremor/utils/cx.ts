// Ported from Tremor Raw (tremorlabs/tremor, MIT license) — cx [v0.0.0].
// Unchanged from upstream.
import clsx from 'clsx';
import type { ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cx(...args: ClassValue[]) {
  return twMerge(clsx(...args));
}
