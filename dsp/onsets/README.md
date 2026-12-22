# dsp/onsets

Where notes start in a signal, as a curve: the onset envelope. Each hop of 128 samples, the signal's spectrum is taken under a Hann window of 1024, each bin's level as a log, and the bins of a band summed where their level rose since 4 hops before. A note's attack lights many bins at once, so the curve peaks at each hit; a steady tone adds little after its start. Each band's curve has its local mean taken out, about half a second each side at 44.1 kHz, and is scaled to an rms of 1, so a quiet band weighs as much as a loud one. One FFT a hop serves every band, so a kick, a snare and a hi-hat are read apart from one pass. A record's faults are taken out first: its rumble by a highpass at 30 Hz, its clicks found above 6 kHz and bridged by a straight line, which serves onsets but not listening.

Depends on: `dsp/filters`, `dsp/measures`.

```ts
import { bandOnsets, sumOf, withoutClicks, withoutRumble } from './index.ts';

const record = new Float32Array(10 * 44100); // a mono track at 44.1 kHz, digitized from vinyl
const track = withoutClicks(withoutRumble(record, 44100), 44100);
const [low, mid, high] = bandOnsets(track, 44100, [[40, 200], [200, 2000], [2000, 8000]]);
const all = sumOf([low, mid, high]); // every band at once, at an rms of 1 again
const firstFrameAt = all.startSeconds; // frame i stands at startSeconds + i × hopSeconds
```

| Export | What it does |
|---|---|
| `bandOnsets()` | Each band's onset envelope from mono samples at a sample rate, in the order of the bands; the window, the hop, the lag of the rise and the reach of the local mean as options, and a callback for the progress (`onsets.ts`). |
| `sumOf()` | Envelopes of one signal summed, scaled to an rms of 1 again (`onsets.ts`). |
| `withoutRumble()` | The samples under a Butterworth highpass at 30 Hz, a new array (`vinyl.ts`). |
| `withoutClicks()` | The samples with each click bridged by a straight line, a new array: a run up to 2 ms over 8 times the median level above 6 kHz, not within 10 ms after a longer run, a hit's decay (`vinyl.ts`). |
| `Band` | A band, its low and its high edge in Hz (`onsets.ts`). |
| `OnsetEnvelope` | A value a hop, never below 0, with the seconds from one frame to the next and the first frame's time, its window's center (`onsets.ts`). |
| `OnsetOptions` | The window's size and the hop in samples, the lag and the reach in frames; `onProgress`, called with the share of the spectra taken, from 0 to 1 (`onsets.ts`). |

Tests: `test/onsets.test.js`, clicks at uneven times peaking within 10 ms, a kick in the low band and a hi-hat in the high, an rms of 1 at any loudness, no value below 0, silence as zeros, a steady tone's start and nothing after it, the hops' times, the progress rising from 0 to 1, and the sum. `test/vinyl.test.js`, rumble at 10 Hz 19 dB down, clicks of 1 to 60 samples gone and nothing else changed, music with drums and a burst over 2 ms left as they were, and silence.
