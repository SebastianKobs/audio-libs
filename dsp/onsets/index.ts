// ---------- dsp/onsets: how strongly a signal's bands rise, hop by hop (its entry) ----------
// Its parts:
//   - onsets.ts: the spectral flux per band, cleaned and scaled to an rms of 1, and their sum;
//   - vinyl.ts: a record's rumble and clicks, taken out before onsets are read.
export { bandOnsets, sumOf } from './onsets.ts';
export { withoutClicks, withoutRumble } from './vinyl.ts';
export type { Band, OnsetEnvelope, OnsetOptions } from './onsets.ts';
