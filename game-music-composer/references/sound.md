# Design by ear, describe by cause

Choose a verb for each part. A signal cuts through, a breath opens, a threat swells. Sketch the closest and farthest sound first. Keep an independent level for each. A sustained part needs an exit. A short one needs a clear transient and room to decay.

## FM and 16-bit color

Start with a carrier alone (`fm, index=0`). Bring in a sine modulator at `ratio` times the carrier. Ratios 1 and 2 reinforce pitches, 3 emphasizes hollow upper partials, fractional ratios introduce beating or metal. `index` is peak phase depth, scaled by velocity. `fall` in seconds takes brightness toward a fraction `hold` while amplitude follows its own contour. `second` adds a third operator at three times the fundamental, fading in 58 ms. Keep high pitches and deep modulation apart to limit aliasing. A small detuning on an answering voice can separate it from the lead. This is general FM color, not a console emulator.

- Glassy reply with a felt tail. Try `ratio=3.01,index=2.6,fall=.075,hold=.025,decay=.45,sustain=.15,release=.23,echo=.17`. If every attack rings, remove two answers before reducing the echo.
- Rounded bass with an audible pick. Try `ratio=1,index=1.45,fall=.07,hold=.16,sustain=.66,release=.045,cut=2600,send=0`. Offset the kick and bass accents or shorten the bass at collisions. Keep the sub in one voice.
- For sample-based 16-bit writing, alternate short gated `harp`, `upright` or `trem` hits with an FM lead. Reuse a small palette, reserve a voice for the reply and send only the last fragment into a filtered dotted-eighth echo. Call unrestricted music chip-inspired. For NES follow [the separate profile](nes.md).

## Recorded and hybrid ensembles

| Source | MIDI | Material |
|---|---:|---|
| upright | 31–89 | Upright piano, soft and firm attacks except highest root |
| bow | 29–60 | Sustained solo double bass |
| fiddle, trem | 55–88 | Violin section, sustain or tremolo |
| harp | 32–65 | Plucked low and middle strings |
| brass | 54–84 | Solo trumpet, strong sustain |

Keep passages near recorded roots in `assets/takes.json`. A take lasts up to 4.5 s. Pitching up shortens it. The nearest root plays at the written pitch. The upright changes take at velocity 77 where available. A high soft piano can still have a hard hammer. Reach first for a plucked answer or a mellow FM voice when a brief calls for an intimate signal.

For every exposed change of instrument, root or velocity layer, inspect one very short and one held note at the written pitch. Calibration includes the strongest 400 ms across each entire recording. The dry source target is −10 LUFS for struck and −13 for sustained samples before the performance envelope and mix. A separate peak cap can lower these further. A slow `fiddle` may vanish on an eighth note even after calibration. Give the bow time, use `trem` for a different articulation, or assign the line to another player. The bank has no true slurs. Plan breaths, shorten repeated attacks and overlap piano releases. A pickup can lead by 8 ms, an answering bow can trail by 18 ms. Keep a shared downbeat.

## Sustained movement

`veil` (29–83) combines a slowly detuned pair with moving upper partials. Start low, e.g. `attack=3,release=5,sustain=.86,cut=1100`. Use at most a few independent pitches at first. `wind` (31–74) sets the center of a filtered air band by pitch. Try a long attack, a low level and a second, differently timed band to one side. The integer `seed` sets motion for either source. Shape the distance across minutes with `ride` and change which player owns the foreground. Leave some air by itself before the return. Use these as designed textures and identify any recorded instruments separately.

## Hybrid ensembles

For hybrid scoring, assign the low transient to a pitched `drum` and the sustain to one bow or FM voice. Use `metal` for rare, short noisy punctuation. Trim high percussion to protect the lead. Move strings above a busy synth or leave rests at its attacks. A calm state needs a complete thought. Add rhythmic pressure for tension, then a counter-theme for combat. Check that all-three-on still has a foreground. Let the fight part disappear at least once.

## Controls

Seconds for `attack=.006, decay=.32, release=.10`. Sustain fraction `sustain=.64`. `swelling=.2` lifts the middle of a gate by 20%. For sampled sustains try `attack=.03,sustain=.94,release=.19,swelling=.16`. For piano use `attack=.002,sustain=.78,release=.34`. For drum use `attack=.001,decay=.10,sustain=.01,release=.08,grit=.28`. Grains differ by integer `seed` on drum and metal. Use `cents` for tuning and `cut` in Hz for low pass below 14000. On sine, triangle and FM, `vibrato` is depth in cents, `delay` its entry in seconds. Triangle here is a free synth. Other synth ranges are FM 24–93, sine 21–103, triangle 24–96, drum 28–74, metal 38–94.

Use `send` for distance into the same stereo room, `echo` for separated repeats. Both are linear amounts per part. Try a close solo at .08 and a background answer at .18. Keep the bass mostly dry. If the melody needs constant gain, remove notes competing for its register. Leave peak headroom for game effects. Verify the final balance, tails and brightness with a person.
