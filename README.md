# Parkway 3DS

An unofficial, non-commercial homebrew engine for the New Nintendo 3DS. It is
designed to run the PokéPark 2: Wonders Beyond (Wii) experience at 30 fps or
better, using assets that **you** convert from **your own** disc.

**This repository contains no game data.** No models, textures, audio, text,
video, executables or recompiled code from the original game are included or
will ever be accepted. Parkway is not affiliated with or endorsed by Nintendo,
The Pokémon Company, Creatures Inc. or Game Freak.

## Status

Milestone 1: the opening chase. Right now the chase runs with simple
stand-in shapes, with a frame-time readout on the bottom screen to check the
30 fps budget (28 ms gate) on real hardware.

## What you need

- A New 3DS or New 3DS XL with Luma3DS and the Homebrew Launcher
- [devkitPro](https://devkitpro.org/wiki/Getting_Started) with the `3ds-dev` group
- Your own PokéPark 2 disc, extracted with Dolphin
  (right-click the game > Properties > Filesystem > Extract Entire Disc)
- Python 3.9+ for the converter

## Build

```sh
make
```

This produces `parkway.3dsx`. Send it to the console with
`3dslink parkway.3dsx` while the Homebrew Launcher is waiting, or copy it to
`sdmc:/3ds/parkway/`.

Every push is also built by GitHub Actions with devkitPro's official
`devkitpro/devkitarm` image; the `.3dsx` is attached to each run.

## Convert your disc

All conversion happens on your own PC, and its output stays there and on your
SD card.

```sh
python3 tools/converter/pwconv.py inventory /path/to/your/extracted/disc
```

This prints what kinds of files the disc holds and writes `inventory.json`.
Later steps build `tutorial.pk` for `sdmc:/3ds/parkway/data/`.

## Controls

| Button | Action |
| --- | --- |
| Circle Pad | Move |
| B (hold) | Dash |
| A | Start or retry |
| SELECT | Reset the worst-frame readout |
| START | Quit |

## Tests

```sh
cc -std=c11 -I source tests/test_chase.c source/chase.c -lm -o test_chase && ./test_chase
python3 tools/converter/tests/test_pwconv.py
```

## Contributing rules

- Never commit, attach or link game data or anything derived from it.
- Never commit decompiled or recompiled code from the original game.
  Write down observed behaviour in `docs/` and reimplement it.
- Measurements (speeds, timings, sizes) are welcome. Transcribed text is not.

## License

MIT for the code in this repository. See `LICENSE`. The license gives no
rights to any game.
