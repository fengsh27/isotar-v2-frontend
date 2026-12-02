# isoTar 2 tutorial videos

Scripted screen recordings for the docs (`app/docs`). Each clip is made by
driving a running isoTar 2 site with Playwright, so it can be re-recorded with one
command whenever the UI changes. No hand editing.

| Clip | Shown on | Covers |
|---|---|---|
| `network-setup` | `/docs/mir-network` | The miR-Network wizard with Load example miRNA / pairs, to Review & Run |
| `network-results` | `/docs/mir-network` | The demo network job: graph, ceRNA score, best bridge, literature verification |
| `target-setup` | `/docs/mir-target` | The miR-Target wizard (seed edit, six tools, Select Target, runtime estimate), to Review & Run |
| `target-results` | `/docs/mir-target` | The demo miR-Target job: consensus, UpSet, search, Compare with WT |
| `target-enrichment` | `/docs/mir-target` | The demo job's enrichment: databases, terms, dotplot |

The setup clips enter the same inputs as the server's demo jobs and stop on
Review & Run **without starting a job**; the results clips open those demo jobs
(found through `GET /api/v1/jobs/demo`). Recording therefore submits nothing,
waits for nothing, and takes about five minutes for all five clips. The site
must have its miR-Target and miR-Network demo jobs registered, with enrichment
and literature verification already run (see the backend README, *Demo
jobs*).

Each clip produces three files in `public/videos/`:

- `<name>.webm`: the video (1280×720, about 1–1.5 MB per 15 s)
- `<name>.vtt`: captions, timed to the steps and shown by default
- `<name>.jpg`: the poster shown before playback

## Re-record

```bash
cd tutorials
npm install                          # once; Playwright reuses the cached Chromium
ISOTAR_URL=http://127.0.0.1:9501 npm run record:network
ISOTAR_URL=http://127.0.0.1:9501 npm run record:target
```

Record one clip only with its name, e.g. `node record-target.mjs results`
(`setup`, `results`, `enrichment`; `node record-network.mjs setup|results`).

- `record:network`: the built-in hg38 example (hsa-miR-101-3p with the 6:U|A
  variant, eight pairs with illustrative correlations), then the demo network
  job. If the example in `lib/pairs.ts` / `lib/networkExample.ts` changes, the
  demo job must be re-run with it (`scripts/submit_demo_jobs.sh <API> mir-network`
  in the backend) so the two clips show the same job.
- `record:target`: hsa-let-7a-5p (precursor hsa-let-7a-1) with the 3:A|G seed
  edit and all six tools, then the demo miR-Target job. The captions name
  HMGA2 (predicted by five tools) and LIN28A (lost for the variant); check
  them against the demo job if it is ever re-run.

Environment variables:

- `ISOTAR_URL`: site to record (default `http://127.0.0.1:9501`)
- `OUT_DIR`: output directory (default `../public/videos`)
- `ZOOM`: page zoom (default `1.15`), so the UI stays legible when the clip
  is shown in a docs column
- `JOB_ID`: record the results clips from this job instead of the demo job

## Changing a clip

The steps and captions live in `record-network.mjs` and `record-target.mjs`; the
shared cursor, caption and clip helpers are in `clip.mjs`. `say()` shows a caption,
and `moveTo()` / `click()` / `type()` animate the cursor. After a UI change,
update the locators (button names, labels), re-record, then check the result on
`/docs/mir-network` and `/docs/mir-target`. The captions are in the `.vtt`
files, not in the video, so check a frame together with its caption. The example correlations are illustrative, and the captions
say so; keep it that way if you change them.
