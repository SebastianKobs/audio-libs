// ---------- dsp/beats: the tempo, the beats and the one of played music (its entry) ----------
// Its parts:
//   - tempo.ts: the tempo, the autocorrelation's best peak under a prior.
//   - tracker.ts: the beats, a chain that follows a tempo that drifts.
//   - downbeat.ts: the one, the phase of the bar with the most low band.
export { downbeatOf, type DownbeatHints } from './downbeat.ts';
export { tempoOf, type TempoOptions } from './tempo.ts';
export { trackBeats, type BeatOptions } from './tracker.ts';
