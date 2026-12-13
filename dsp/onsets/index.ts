// ---------- dsp/onsets: how strongly a signal's bands rise, hop by hop (its entry) ----------
// Its parts:
//   - onsets.ts: the spectral flux per band, cleaned and scaled to an rms of 1, and their sum.
export { bandOnsets, sumOf } from './onsets.ts';
export type { Band, OnsetEnvelope, OnsetOptions } from './onsets.ts';
