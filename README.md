# Floating Tree on one DGX Spark

A 3D scene that DeepSeek-V4.1-Flash-1214 wrote by itself, running on a single NVIDIA DGX Spark in my home lab.

[![The finished tree next to the run times](media/result-card.png)](media/film.mp4)

[45-second film](media/film.mp4)

## What this is

[Floating Tree](https://github.com/sudoingX/floating-tree) is a test for coding agents by [@sudoingX](https://x.com/sudoingX). You give the agent one file and an empty folder. It has to build a tree on a floating island in Three.js, pass 12 tests and then pass a check of the rendered page.

He tried a 1.55-bit version of this model on one Spark. It failed twice, so he [concluded](https://x.com/sudoingX/status/2136547303368561030) that the model needs two Sparks. I run a different version, with [2-bit experts](https://huggingface.co/runtimenoteslabs/DeepSeek-V4.1-Flash-1214-2bit-1x-DGX-Spark) and nothing pruned, so I gave it the same test.

It passed on the first try, without help.

| | My run, one Spark | His run, two Sparks |
|---|---:|---:|
| All 12 tests pass | 93 min | 27 min |
| Page check passes | 129 min | 38 min |
| Agent stops | 177 min | 56 min |

I used Codex and he used Hermes, so this isn't a clean hardware comparison. His times are from [this post](https://x.com/sudoingX/status/2136250822963204191).

I ran it once. I don't know how often it would pass.

The tree isn't what the spec describes either. It should have one wide, round crown. This one has clumps of leaves on thick branches. The model can't see images in my setup, so it never noticed.

## Run it

You need Node.js 18 or newer.

```bash
cd build
npm install
npm run dev
```

Open http://localhost:5173. Drag to rotate and scroll to zoom.

To run the tests, leave that running and open a second terminal in `build`:

```bash
npx playwright install chromium
npm test
npm run smoke
```

`npm run smoke` can hit its 30-second limit on a machine without a GPU. It did on my laptop. This gives it more time:

```bash
npm run smoke -- --timeout=90000
```

## What's in here

- `build/` is the project exactly as the model left it.
- `results/timeline.csv` lists each edit and test run by minute.
- `results/model-calls.csv` has the tokens and time of all 83 model calls.
- `results/grade.txt` is my own rerun of the tests afterwards.

The prompt was section 0 of the spec, unchanged. I used Codex CLI 0.180.0 with high reasoning and a 262K context window. Codex ran on my laptop and the Spark served the model.

## Run the model yourself

The engine and setup are in [DeepSeek-V4.1-Flash-1214-1x-DGX-Spark](https://github.com/runtimenoteslabs/DeepSeek-V4.1-Flash-1214-1x-DGX-Spark). I wrote about how it works on [Runtime Notes](https://runtimenotes.com/blog/optimizing-deepseek-v4-1-flash-1214-inference-on-a-single-gb10/).

## License

Apache 2.0, same as the Floating Tree spec. The spec, tests and project files in `build/` are @sudoingX's work.
