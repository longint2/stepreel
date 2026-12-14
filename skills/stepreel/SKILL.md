---
name: stepreel
description: Create, replay and check illustrated StepReel tutorials for a local HTML demo or loopback web app. Use for updating walkthrough screenshots, verifying instructions against a release, or exporting a captioned MP4 from a StepReel recipe.
---

Use the StepReel checkout containing cli.mjs. The skill ships two directories below its root. Resolve user paths from the original working directory before switching directories. With a standalone skill copy, locate the checkout in the current project.

- Inspect a trusted demo with `node cli.mjs map PAGE --locale zh-CN`. To see controls in a menu, add e.g. `--do '[["click","#pick"]]'`. Browser actions can mutate locally served apps. Work with demo data and stay within the user's permission.
- For a click-only tour, use `node cli.mjs quick PAGE --click '#first' --click '#second' --result '#value' -o FRESH_DIR`. This executes each click and writes an editable recipe. Do not repeat actions against a live system just to change audio.
- To remake video from a passing result directory and PNGs, use `node cli.mjs render CAPTURE_DIR -o NEW_DIR`. Supply --audio with a folder of step-ID WAVs, or --narrate for a local English or Chinese preview. Use speak for conversational narration and say for the exact on-screen caption. Keep numbers bound to the same read fields.
- Reuse a matching JSON recipe. To start a new one, follow examples/cost-en.json. The page path is relative to the recipe. Prefer stable IDs, a short selector for the focus ring, and a visible wait target after asynchronous changes. Keep IDs unchanged between versions. Actions run sequentially unless reset is true.
- Read claims from the page with read and interpolate them in say. For known facts add independent expect checks, including the applicable date or filter. Avoid turning the new output into its own expected result.
- Run `node cli.mjs run RECIPE -o FRESH_DIR`. For a refresh add `--against APPROVED_DIR/result.json`. Add `--video` if needed. Inspect compact stdout first. On exit 1, check the affected captions and failed selector before rerunning. A skipped step has no evidence. Exit 2 means setup or export failed.
- Check the actual focus and caption in index.html. Hand over that self-contained file, or guide.md together with its PNGs. A video uses annotated screenshots, an animated pointer and optional narration. Check screenshots and data before sharing outside the workspace.
