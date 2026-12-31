# Writing a score

Keep a small JSON file for each sketch, revision and finished cue. From this skill's `scripts` directory, build once and run the native binary from that same directory. Use absolute paths for your project. No package downloads, external audio libraries, server or account are needed.

```sh
blood build --offline --release --opt 1 -o /path/to/project/music
/path/to/project/music /path/to/project/score.json /path/to/project/mix
```

On Windows use PowerShell in an x64 Native Tools environment, e.g. `blood build --offline --release --opt 1 -o C:\work\music.exe` then `& C:\work\music.exe C:\work\piece.json C:\work\mix`. When Clang is outside PATH, set `BLOOD_CC` to its full path and include its directory in PATH for that process. Use an empty output directory for each version. Append `--lufs -27` to set a different target.

Use [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28) with its matching standard library. The compiler changes before 1.0. Use optimization level 1 to avoid a loop optimizer issue in Clang 23.1.6.

- [Windows 10/11 x64](https://github.com/anomalyco/blood/blob/v0.0.28/docs/windows-bootstrap.md) is experimental. Use Clang 16+, lld-link, MSVC C++ desktop Build Tools and a Windows SDK. If linking fails on msvcrt.lib, check the x64 developer shell's LIB paths.
- macOS 15 or later on Apple silicon requires Xcode Command Line Tools.
- Linux x86-64-v3 or ARM64 requires glibc 2.27+ and Clang 16+ on a [supported CPU](https://github.com/anomalyco/blood/blob/v0.0.28/README.md#get-started).

Ask before installing system tools. Keep the WAV bank and its manifest together. Memory use grows with length and layer count. Ten minutes of stereo PCM24 uses about 159 MB per WAV, plus working memory during rendering.

## A playable sketch

```json
{
  "title":"Step outside", "bpm":90, "bars":3, "beats":3,
  "layers":["air","footsteps"],
  "parts":{
    "bell":{"source":"fm","db":-6,"pan":0.2,"echo":0.18,
            "patch":{"ratio":3,"index":2,"fall":0.09}},
    "floor":{"source":"sine","db":-5,"layer":"footsteps"}
  },
  "lines":[
    {"part":"bell","bar":1,"text":". A4@69 D5:2@93 E5 C5 | B4:3@74 .:3 | .:2 A4 F4 E4:2 |"}
  ],
  "notes":[
    {"part":"floor","beat":0,"pitch":"D3","length":2.75,"vel":74},
    {"part":"floor","beat":3,"pitch":"G2","length":4.5,"vel":79}
  ],
  "rides":{"bell":[[0,-4],[3,0],[7,-2],[9,-4]]}
}
```

- Set `title`, `bpm`, `bars` and `parts`. Default meter is four quarter beats. Use `"beats":3.5` for 7/8. Duration in seconds is bars × beats × 60 / bpm. Keep one tempo and meter per score. Map optional sections by starting bar, e.g. `"sections":{"1":"Call","6":"Answer","17":"Exit"}`.
- Use `"mode":"song"` or `"mode":"ambient"` for a written ending. Leave time after the last gate for its release plus the longer of the room time or 2.25 beats of echo. Only `"loop"` (default) wraps tails and timing offsets. Room duration `room` defaults to 0.72 seconds and accepts 0.1 to 4. For `"nes":true` read [the chip profile](nes.md).
- Each part needs a `source` from [the palette](sound.md). Optional routing values are `db` (0), `pan` (−1 left to 1 right, default 0), `send` (0.1), `echo` (0), `voices` (one simultaneous gate), `span` (e.g. `["C3","G5"]`) and `layer` (the first). Releases may overlap outside NES. Put instrument controls inside `patch` on a part, line or note. Use JSON decimals with a leading zero. Keep routing on the part. Give an echoed answer its own part.
- Write `lines`, `notes` or both. Each line starts at `bar` (one-based) plus `offset` in beats (0). Each space-separated token advances by `unit` beats (0.5). `C#4:3@91` holds three units at velocity 91, `.:2` rests two. A vertical bar checks the bar line. `gate` scales held duration (0.9) and `shift` transposes by semitones (0). Use 0.25 for sixteenths and 0.3333333333333333 for triplets at three per beat. Copy short strings to repeat a gesture and rewrite its reply.
- Each explicit note uses zero-based `beat`, `pitch` (MIDI number or note name, C4 = 60) and `length` in beats. Both forms accept `vel` (1 to 127, default 80) and `ms` (timing offset in milliseconds, default 0).
- Optional `rides` give increasing beat and dB pairs by part. The curve interpolates in dB before sends, holds endpoints, and needs matching endpoint levels for a loop. On NES use hardware controls instead.
- List `layers` in cumulative order with the base first. Default is `["base"]`. Use unique lowercase IDs beginning with a letter, then letters, digits, hyphens or underscores. Reserve `mix` for the master. Each part and layer needs material.

## Inspect the export

`mix.wav` and additive WAVs start at zero, 44.1 kHz stereo PCM24. `score.json` keeps notes, patches and automation. Start every layer together and ramp gains over 60–150 ms as all cursors advance. The master sums all layers. Play either the master or the active layers. Loop over [0, frames) only when `loop_frames` is present.

One static gain preserves the composition. Defaults are −22 LUFS for songs and loops and −25 for ambience. Use e.g. `--lufs -27` for a distant scene. The loudest 400 ms must stay below −16 LUFS (−19 for ambient), and estimated 4× peak below −4 dBFS. A loud moment on the master, a layer or a cumulative state can lower the whole set. Individual layer normalization breaks the sum. These are engineering starting points. Playback volume is a separate listener choice.

Read `checks.json` before delivery.

- Trace section start times, RMS, note counts and instrumentation. Review repeated onset/pitch bars, velocity changes, exposed ranges and maximum gates. `no_attacks` can include holds. `silence_ms` is the longest run below −60 dB RMS in 50 ms windows, circular for loops. `swing_db` is the difference between the 90th and 10th percentile.
- Locate `max400_at_s`. Compare its level with the integrated value. Investigate a difference over 5 LU, a single held tone dominating the scene or a sharp change of sample. In non-chip music `direct_at_max400_dbfs` ranks dry parts by RMS in that window. `direct_rank_500ms` lists time and the new order when it changes. These exclude room, echo and very faint parts. For NES the player lists scheduled channels. Isolate an exposed passage in a copy with fixed part gains. Compare against its accompaniment at the same trim.
- `power_pct` spans <40, 40–140, 140–500, 500–2000, 2000–6000 and >6000 Hz. Check bass against kick and midrange against speech. A narrow resonant note can dominate inside one band.
- Inspect first and last beats. A loop step over 0.002 amplitude and twice the local 99.9th percentile is flagged. For linear cues the first sample and last 20 ms must peak below −55 dBFS. Check encoded copies again for duration, levels, delay and padding. No meter proves that a turn feels natural or a lead is comfortable.

Open the generated `listen.html` beside mix.wav. Playback is manual. Use the section markers, jump to the ending or loop point and mark a time for feedback.
