# dsp/beats

The beats of played music, read from an onset envelope (`dsp/onsets`): a band that speeds up, a drummer a few milliseconds off, a push before the beat. The tempo is the best peak of the envelope's autocorrelation at a beat, a half bar and a bar, weighed by a prior near 110 bpm, so the 8ths between the beats don't double it. The beats are then the chain of frames that gathers the most onset strength, each gap off the local period costing a penalty (Ellis 2007). The one is the phase of the bar whose beats carry the most low band, where the kick and the bass land, never a beat of a clear backbeat. Beside a backbeat, it is the beat where the bass is loudest, as a bass that sounds already hides its own onset.

Depends on: `dsp/onsets`.

```ts
import { bandLevel } from '../measures/index.ts';
import { bandOnsets, sumOf } from '../onsets/index.ts';
import { downbeatOf, tempoOf, trackBeats } from './index.ts';

const track = new Float32Array(60 * 44100); // a mono track at 44.1 kHz
const [low, mid, high] = bandOnsets(track, 44100, [[40, 200], [200, 2000], [2000, 8000]]);
const all = sumOf([low, mid, high]);
const bpm = tempoOf(all); // NaN for silence
const beats = trackBeats(all); // seconds from the track's start
const bassAt = (at) => bandLevel(track, 44100, 40, 200, at - 0.02, at + 0.13);
const one = downbeatOf(beats, low, 4, { snare: mid, bassAt }); // beats[one], beats[one + 4] … are the ones
```

How it works:

1. Each tempo from 60 to 180 bpm is scored by how strongly the envelope repeats a beat, a half bar and a bar of 4 later, the mean of the three. A syncopated pattern may repeat only by the half bar. The best peak, weighed by the prior, is the period.
2. Windows of 6 s, a window every 3 s, each read their own peak of the same score within 15% of it, blurred over 3% first. A peak counts only where it stands 20% over the window's product at the whole's period. The median of 5 windows is the local period.
3. Each frame's score is its onset strength, plus the best score 0.7 to 1.4 local periods before, less 400 × the squared log of that gap over the local period.
4. The best chain ends in the last period. Beats at either end under half the beats' rms are silence, and dropped.

| Export | What it does |
|---|---|
| `tempoOf()` | The tempo in beats a minute; NaN where the envelope repeats at no tempo in the range (`tempo.ts`). |
| `trackBeats()` | The beats' times in seconds; none for an envelope with no onset or no tempo (`tracker.ts`). |
| `downbeatOf()` | The index of the first one among the beats, from 0 to the beats a bar less 1, 4 beats a bar unless told. Given the snare's band, the beats of a clear backbeat are left out; given the bass's level too, it decides between the other two (`downbeat.ts`). |
| `DownbeatHints` | The snare's band, and the bass's level in dB at a time (`downbeat.ts`). |
| `TempoOptions` | The tempo range searched, the prior's tempo and its spread in octaves (`tempo.ts`). |
| `BeatOptions` | The tempo's options, the penalty's tightness, the window in seconds and how far a local period may stray (`tracker.ts`). |

Tests: `test/beats.test.js`, the tempo of pulses, of beats with 8ths between and of a pattern that repeats by the half bar, a steady beat, a drift from 88 to 100 bpm played ±15 ms off, loud pushes before the beat, a stretch with no clear pulse, silence, and the one in bars of 4 and 3, beside a snare with more low band than the kick and where the bass rises more on the three. `test/records.test.js`, a worn record's beats, its crackle and rumble taken out first.
