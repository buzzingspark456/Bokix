// Ported from Tremor Raw (tremorlabs/tremor, MIT license) — getYAxisDomain
// [v0.0.0]. Unchanged from upstream.
export const getYAxisDomain = (autoMinValue: boolean, minValue: number | undefined, maxValue: number | undefined) => {
  const minDomain = autoMinValue ? 'auto' : (minValue ?? 0);
  const maxDomain = maxValue ?? 'auto';
  return [minDomain, maxDomain] as [number | 'auto', number | 'auto'];
};
