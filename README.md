# Game Music Composer

Write an editable JSON score and render it offline with Blood. The same renderer handles songs, ambient pieces, seamless loops, synchronized layers and NES cues.

## Get started

1. Install [Blood 0.0.28 and the native build tools for your platform](game-music-composer/references/score.md#writing-a-score).
2. Give your agent the [skill directory](game-music-composer/) with its recordings and references intact. To work by hand, copy the [two-layer example](game-music-composer/references/score.md#a-playable-sketch) into a new project as `score.json`.
3. Build and run from `game-music-composer/scripts`. Use absolute paths and a new output folder for each revision.

```sh
blood build --offline --release --opt 1 -o /path/to/project/music
/path/to/project/music /path/to/project/score.json /path/to/project/take-01
```

On Windows, follow the [PowerShell instructions](game-music-composer/references/score.md#writing-a-score). Reuse the executable when you revise the score.

Open `listen.html` beside `mix.wav` and press Play. The output includes the score, measured levels and loop checks in `checks.json`, plus a WAV per layer for layered cues. NES cues also include `loop.vgm`.

## References

- [Compose and revise a cue](game-music-composer/SKILL.md)
- [Arrange a longer piece](game-music-composer/references/form.md)
- [Choose instruments](game-music-composer/references/sound.md)
- [Work within NES channel limits](game-music-composer/references/nes.md)
- [Recording credits](game-music-composer/references/sources.md) and [CC0 license](LICENSE)
