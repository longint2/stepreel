# StepReel

Write one browser walkthrough. Replay it after a release to check the numbers, refresh the screenshots and see exactly which step broke.

[中文说明](README.zh-CN.md) · [English example](examples/cost-en.json) · [Agent instructions](skills/stepreel/SKILL.md)

[Try the live walkthrough](https://longint2.github.io/stepreel/) · [See a broken tutorial](https://longint2.github.io/stepreel/review.html) · [Download the example video](https://github.com/longint2/stepreel/releases/latest/download/stepreel-demo.mp4)

![StepReel replay with a highlighted date picker and chapter navigation](docs/preview.jpg)

## From two clicks to a guide

Run the following from the checkout with Node 20+ and Google Chrome.

```sh
npm ci
node cli.mjs quick examples/cost.html --click '#pick' --click '#week' --result '#value' -o build/week
```

Open **build/week/index.html**. The three scenes use actual labels and the displayed $6.93 estimate. Edit **build/week/recipe.json** to replace generic titles and add independent checks. Quick executes clicks in order, once, and expects visible text on the targets. Use a hand-written recipe for inputs, icons or asynchronous states.

## Run locally

Use Node 20+ and Google Chrome. A Chromium executable can be supplied via `STEPREEL_CHROME`. If Chrome is unavailable, StepReel tries Playwright's installed Chromium. For a clean browser install use `npx playwright-core install chromium` after installing dependencies.

```sh
npm ci
node cli.mjs run examples/cost-en.json -o build/first
node cli.mjs run examples/cost-en.json -o build/next --against build/first/result.json
node examples/drift.mjs
npm test
```

Open build/first/index.html in a browser. Click the orange highlight, pick a chapter, play the slides or use the arrow keys. All screenshots are embedded. To publish Markdown, keep guide.md next to the PNG files. For a 720p silent, captioned MP4 and a WebVTT file, add `--video` to a fresh run. It needs FFmpeg with libx264 on PATH or the FFMPEG environment variable pointing at the executable. The video uses the recorded screenshots with camera moves and an animated pointer aimed at each focus element. It does not record the user's cursor.

## Export again without replaying actions

```sh
node cli.mjs render build/first -o build/silent
node cli.mjs render build/first -o build/spoken --narrate
node cli.mjs render build/first -o build/recorded --audio my-voice
```

Choose one export. Supply FFmpeg as described above. **render** reads the passing result.json and corresponding PNGs. It regenerates the player and video without loading the app. Keep those files together. For new screenshots or changed claims, rerun the recipe.

- **--narrate** selects an installed local engine in this order: Qwen3-TTS, Kokoro, then macOS system speech. Use **--voice qwen:serena**, **--voice kokoro:62** or **--voice system** to pin a voice. An explicit selection fails if unavailable.
- **--audio DIR** takes one WAV recording per step ID, such as my-voice/week.wav. Use recordings you can share for public releases.
- **--video** on quick or run makes a silent video. The narration options also work directly on quick and run and imply video export.
- Silent slides and supplied WAVs default to a five-second minimum. Synthesized scenes follow speech with a 2.6-second minimum. Set seconds from 2 to 60 per step. A longer recording extends its scene automatically. timing.json and guide.vtt follow the resulting frame boundaries.

Each run needs a new output directory. The drift example writes build/changes/review/index.html with intentionally altered dates, a wrong price and a missing control. Give it another folder as an argument on subsequent runs. The two HTML fixtures use synthetic data from longint2's [AgentCost Local](https://github.com/longint2/agentcost-local) and [OpenSheetDiff](https://github.com/longint2/opensheetdiff) under MIT.

## Optional local narration

Use Python 3.12 or 3.13. Install one model in this checkout. Both setup commands download dependencies and weights. Synthesis uses local files. You can still use --audio without Python.

```sh
# Apple Silicon, approximately 2.3 GB of weights
python3 tools/setup_voice.py --qwen
# Smaller alternative, approximately 147 MB download
python3 tools/setup_voice.py
```

The [Qwen3-TTS MLX model](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-4bit) defaults to Serena in Chinese and Ryan in English. Vivian, Uncle_Fu and Aiden are also available. [Kokoro v1.1](https://github.com/k2-fsa/sherpa-onnx/issues/1942) accepts speaker IDs 0 through 102. For an offline model archive, pass the verified kokoro-int8-multi-lang-v1_1.tar.bz2 path to setup_voice.py.

Keep exact details in **say** and add an optional **speak** line for narration, such as `"speak": "At these rates, that works out to {estimate}."`. Both fields use the same named facts. The VTT follows the spoken copy when synthesizing. Check number pronunciation and speaker consistency before sharing. Re-run the recipe once to capture new lines before using render.

## Give an agent a short, replayable task

```sh
node cli.mjs map examples/cost.html --do '[["click","#pick"]]'
```

Map returns up to 60 visible controls and headings, without the full DOM. Inspect a specific page state with --do. For example, save the following JSON beside cost.html.

```json
{
  "title":"Compare estimates",
  "page":"cost.html",
  "locale":"en-US",
  "steps":[{
    "id":"week",
    "title":"Check the last seven days",
    "do":[["click","#pick"],["click","#week"]],
    "focus":"#value",
    "read":{"period":"#dates","estimate":"#value"},
    "expect":{"estimate":"$6.93","period":"Dec 6 – 12, 2026"},
    "say":"The demo estimate for {period} is {estimate}.",
    "zoom":1.3
  }]
}
```

| Field | Behavior |
| --- | --- |
| page | Trusted file relative to the recipe, or a loopback HTTP(S) URL |
| id | Stable lowercase identifier starting with a letter |
| do | Ordered arrays for click, fill, select or press. The last three take a string value after the selector. Optional |
| wait | Optional selector to wait for after actions. Use a selector matching the completed state |
| focus / zoom | One visible element for the outline. Optional zoom from 1 to 2.4 |
| read / expect | Map names to selectors and optional exact strings. Whitespace in visible text is normalized. Prices should include the dates that give them meaning |
| say | Caption with optional placeholders from read. Put fixed copy here only if it is stable |
| seconds | Optional scene duration in seconds, minimum 2 and maximum 60 before voice adjustment |
| reset | Start from a new browser context. Use to resume an independent path after a failure |

## Review changes

A successful replay returns exit 0 and one short JSON object. Save a human-reviewed result.json as the baseline. Exit 1 identifies changes against expectations or a baseline, a blocked action, or skipped dependent steps. Check the draft and repair the recipe or app. No video is made on exit 1. Exit 2 signals configuration or export failure. A failed video export may leave usable HTML.

Checks cover declared text, captions, step titles, order and membership. They cannot certify every claim in prose, detect every visual regression or infer what a removed control should do. Captured content can include personal information. Use trusted fixtures. The browser uses a fresh context, an offline mode for files and same-origin request routing for loopback apps. Use trusted pages because this setup provides no security isolation. Commands never require a model API key.

## Context measurement

The two five-step Chinese examples returned 30 and 31 text tokens on success versus 616 and 569 for their minified result files. The optional script test/context.mjs counts both via js-tiktoken 1.0.21 with o200k_base. Install it separately with `npm install --no-save --package-lock=false js-tiktoken@1.0.21`, then run `node test/context.mjs`. Output paths are normalized. These figures describe two ways of reading the same result. They exclude authoring, images, retries and model calls. No end-to-end savings have been measured.

Run the full video integration test with `STEPREEL_VIDEO_TEST=1 npm test` on a machine with FFmpeg. The test deletes the temporary app before rendering a WAV-backed movie and checks the subtitle boundary and audio.

Built by longint2 with Codex. MIT license.
