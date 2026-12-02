## 1. Project Overview

**isoTar 2** (repositories still named isoTar-v2 / isotar-v2-frontend) is a web-based bioinformatics tool for **miRNA-centered target prediction and downstream enrichment analysis**.

### Workflows

Three analysis workflows are supported. They do **not** all live behind one
wizard entry point:

| Workflow | Key ID | Route | Steps |
|---|---|---|---|
| miR-Target Prediction | `mir-target` | `/run?workflow=mir-target` | Species → miRNA → Operation → Tools → Configuration → Review |
| miR-LncRNA Prediction | `mir-lncrna` | `/run?workflow=mir-lncrna` | Species → miRNA → Operation → Tools → Configuration → Review |
| miR-Network Visualization | `mir-network` | `/network` | Species → miRNA → ceRNA Pairs → Configuration → Review |

`?workflow=` only distinguishes the two single-miRNA workflows, and
`RunPageClient` resolves anything that is not `mir-target` to `mir-lncrna`.
`mir-network` is a separate route with its own store and its own step
components (`components/wizard-network/`); it is never reachable from `/run`.

Workflow-specific details:

- **`mir-target` / `mir-lncrna`** share a 6-step single-miRNA sequence. The Configuration step exposes an optional **Select Target** card for filtering predictions to specific gene labels / Ensembl, FlyBase or WormBase gene or transcript IDs (`mir-target`; RefSeq IDs are refused here though the backend API still takes them) or lncRNA gene labels / Ensembl, FlyBase or WormBase IDs (`mir-lncrna`; a label or gene ID selects every transcript of the gene, a transcript ID one isoform; only lncRNAs with an official symbol have a label, backend >= 0.3.41).
- The **miRNA step** of both offers two input modes: pick a catalog miRNA for the chosen species, or enter a **custom sequence** (`useCustomMirnaSeq`). Custom mode requires both a name and a mature sequence of 17–30 nt, and the wizard **skips the Operation step** entirely (`next()`/`back()` jump by 2 between miRNA and Tools) — there is no precursor to shift or modify against.
- **`mir-network`** runs **exactly one** miRNA (`MAX_NETWORK_MIRNAS` = 1) against both the gene and lncRNA target pools, scores the supplied ceRNA pairs, and renders the result as a tripartite Cytoscape graph. One miRNA, not several, because each pair carries `corr(miRNA, gene)` and `corr(miRNA, lncRNA)` — a second miRNA would make every pasted correlation ambiguous. This is far stricter than the backend's `ISOTAR_MAX_NETWORK_MIRNAS` (default 20), which still rejects anything above its own limit. Its **Select miRNA** step hosts the **Variants** editor: any number of variants (shift and/or per-position modifications) of that one miRNA, compared against the WT prediction in a single job. There is no dedicated Operation step — variant operations live inline with miRNA selection.
- **`mir-network` has no Tools step.** It always runs every tool available for the species: all six on the gene pool, five on the lncRNA pool (TargetScan is excluded there), minus TargetScan entirely on the five species with no TargetScan release. The set is fixed because the ceRNA score divides by the tools actually run — a user-varied tool list would make scores incomparable between jobs. Use `networkToolsForSpecies` / `networkToolTotals` (`lib/constants.ts`), which mirror the backend's `_network_tool_totals`.
- **`mir-network` requires at least one ceRNA pair.** Discovery mode (an empty pairs box) is no longer offered: it ranks candidate targets by how many distinct miRNAs hit them, which carries no signal when a job has exactly one miRNA — every target ties at degree 1. The backend still implements discovery for other API clients; the wizard just never reaches it.

### Core workflow
```
species → miRNA(s) → [operation | pairs + variants] → prediction tools → configuration → job → results
```

### Key characteristics
- miRNA is the **primary biological entity**
- Operations (e.g., *shift*, *modification*) are **semantic transformations**, not parameters
- Jobs are **asynchronous, reproducible, and shareable**
- Each job produces a **manifest** that fully captures provenance

---

## 2. Technology Stack

### Frontend
- **Next.js 16 (App Router)** + **React 19**
- **HeroUI** (component library)
- **Tailwind CSS 4**
- **Zustand 5** (wizard state management)
- **Cytoscape.js** + `cytoscape-klay` (the `mir-network` graph)

There is no test suite. `yarn lint` (ESLint) and `yarn build` are the only
automated checks. Releases go through `standard-version` (`yarn release`),
which bumps `package.json` and writes `CHANGELOG.md` from conventional-commit
messages — so commit messages matter. `NEXT_PUBLIC_APP_VERSION` is injected
from `package.json` at build time and surfaced in the UI. The image tags in
`docker-compose.yml` (and the pinned `docker run` example on
`/docs/deployment`) are maintained by hand: bump them, together with the
backend repo's `docker-compose.yml` and `INSTALL.md`, when a release pair is
pushed to Docker Hub.

### Backend (assumed / external)
- RESTful API
- Async job execution (HPC / cluster-friendly)
- Job-scoped result storage

### Canonical communication pattern
```

Frontend (stateless) → API → Job → Results

````

---

## 3. Source of Truth Hierarchy

LLM agents MUST respect the following hierarchy:

1. **Job Manifest** (YAML / JSON)
2. Backend API contracts
3. Frontend state (wizard store)
4. UI components

⚠️ The UI is **not** the source of truth — it only reflects job state.

---

## 4. Core Domain Concepts (Do NOT redefine)

### 4.1 miRNA
- Single miRNA per job for every workflow — `MAX_NETWORK_MIRNAS` is **1**, so `mir-network` differs only in running both target pools and scoring pairs
- Example: `hsa-miR-495-3p`
- Validated against authoritative sources (e.g., miRBase)
- The per-species catalog is bundled client-side as `data/<genome>_mature_pre_mirna_ext.json` (human uses the unprefixed file) and loaded through `lib/mirnaData.ts`. Location fields are inconsistently typed across species files, so every record goes through `normalizeRecord`; precursor sequence resolution falls back `ext_pre_seq → pre_seq → mature_seq`
- ⚠️ The extended mature coordinates also disagree **by convention**:
  `ext_mature_loc_start` is 0-based in the human file and 1-based inclusive in
  the nine others (`ext_mature_loc_end` reads the same either way). Never read
  `ext_mature_loc_start` directly — go through `extMatureWindow`
  (`lib/mirnaData.ts`), which anchors the window on `mature_seq` itself, or
  through `resolvePrecursor` / `resolveShiftedMature`, which already do. Read
  1-based, the human window carries one extra precursor base at the 5′ end.
  The backend's `mirna_processing.py` resolves the window the same way
  (`anchored_mature_start`, since isoTar-v2 `1ab6543`), so a shifted variant
  matches the frontend preview for all ten species. Before 2026-11-08 both
  sides were off by one — the frontend numbered human positions one too high,
  and the backend cut shifted variants one base 3′ for the nine other species —
  so older jobs may not have run the variant they asked for
- A custom mature sequence (17–30 nt, named by the user) may be supplied instead of a catalog ID; it is submitted as `mirna_seq` with the name in `mirna_id`
- Species-specific interpretation

### 4.2 Operation
Operations describe **what is done to the miRNA**, conceptually.

Allowed values:
- `shift`
- `modification`

Operations are:
- Optional
- Chosen **before** tools (single-miRNA workflows)
- In `mir-network`, operations attach to **variants**, not the miRNA itself. The selected miRNA may carry any number of variant specs (`{shift?, modifications?}`); the WT prediction is always included implicitly. A single job compares WT against multiple variants of that miRNA — with one miRNA per job, variants are the module's comparison axis.

---

### 4.3 Prediction Tools
- The full set is `TOOL_OPTIONS`: `miRanda`, `miRmap`, `Targetscan`, `RNAhybrid`, `PITA`, `DMISO`
- Multiple tools MAY be selected — in `mir-target` / `mir-lncrna`. `mir-network`
  has no tool choice at all (see §1); its set is derived from the species
- Tool scores are preserved verbatim
- Aggregation happens **after prediction**

TargetScan is the one tool with availability constraints, because it ignores the
target FASTA and scores against its own precomputed 3′ UTR alignments:

- **By species** — `TARGETSCAN_SPECIES` (`lib/constants.ts`) allows only
  `9606`, `10090`, `7227`, `7955`, `6239`. It must stay in sync with the
  backend's `TARGETSCAN_GENOMES` (`app_v1/parse_result.py`), which rejects a
  mismatch with HTTP 400. Rat, macaque, chimpanzee, opossum and dog have no
  TargetScan release at all.
- **By workflow** — TargetScan is in `LNCRNA_INCOMPATIBLE_TOOLS`, so it is
  unavailable for `mir-lncrna` and runs on the gene pool only in `mir-network`.
  PITA *is* lncRNA-compatible: it scores whatever FASTA reaches its `-utr` flag.

Gate tool availability through `isToolSupportedForSpecies` /
`isToolSupportedForWorkflow` rather than re-deriving these rules.

⚠️ `StepTools` currently prunes unsupported tools *from the store* in a
`useEffect`. That is a known violation of §7.3 ("no silent defaults") — see
`TODO.md`, symptom 3.

---

### 4.4 Species
- Mandatory
- Determines biological scope
- Changing species invalidates predictions
- `SPECIES_OPTIONS` holds the 10 supported taxa. Every species but human carries
  a fixed `genome` code; human (`9606`) has `genome: null` and requires the user
  to choose `hg19` / `hg38` (`humanReference`), which becomes the `genome` field
- Downstream enrichment is offered only where the genome maps to an Enrichr
  organism — `enrichmentOrganismForGenome` returns Human / Mouse / Rat and
  `null` for everything else, which hides the feature

---

### 4.5 Job
A job is:
- Immutable once started
- Identified by `job_id`
- Fully described by its manifest
- Executed asynchronously

---

## 5. Job Manifest (Critical Artifact)

Every job MUST have a manifest.

### Required properties
- miRNA
- operation
- tools (with versions)
- species
- configuration
- software version

### Example (simplified)
```yaml
job_id: isotar-2026-00123
input:
  mirna:
    id: hsa-miR-495-3p
operation:
  type: shift
prediction:
  tools:
    - name: Targetscan
      version: "8.0"
species:
  taxonomy_id: 9606
configuration:
  cores: 8
software:
  isotar_version: "0.1.0"
````

LLM agents must **never fabricate** manifest fields.

### Job payload fields (`POST /api/v1/jobs`)

Shared fields:

| Field | Type | When included |
|---|---|---|
| `workflow` | string | always |
| `tools` | string[] | always |
| `genome` | string | when species has a fixed genome code (or human ref chosen) |
| `cores` | number | always |

Single-miRNA workflows (`mir-target`, `mir-lncrna`):

| Field | Type | When included |
|---|---|---|
| `mirna_id` | string | always — the validated miRNA ID, or, in custom-sequence mode, the user-supplied name |
| `mirna_seq` | string | custom sequence mode (whitespace stripped, uppercased) |
| `modifications` | string[] | when modification operation is set |
| `shift` | string | when shift operation is set |
| `pre_id` | string | when a specific precursor is chosen (never in custom-sequence mode) |
| `targets` | string[] | when target IDs are specified (both `mir-target` and `mir-lncrna`). For `mir-target` the backend resolves a gene label or Ensembl gene ID to every RefSeq isoform of the gene and an Ensembl transcript ID to its exact RefSeq twin only (no twin → 400 with a reason, never widened to the gene); `POST /api/v1/targets/validate` returns the same resolution per entry (`matched_by`, `symbol`, `refseq_count`, `reason`), which the Select Target card displays. For `mir-lncrna` a gene label or Ensembl gene ID selects every transcript of the lncRNA gene and a transcript ID one isoform; validate returns `matched_by` (`transcript` / `gene` / `symbol`), `genes`, `symbol`, `transcript_count`, `reason` (backend >= 0.3.41) |

Network workflow (`mir-network`):

| Field | Type | When included |
|---|---|---|
| `mirna_ids` | string[] | always (1..`MAX_NETWORK_MIRNAS`) |
| `pre_ids` | Record<mirnaId, preId> | when any selected miRNA has an explicit precursor choice |
| `pairs` | `{gene, lncrna, corr?}[]` | **always** — 1..`MAX_NETWORK_PAIRS` (100). `corr` holds `mirna_gene`, `mirna_lncrna`, `gene_lncrna`, each optional and each a magnitude `0 ≤ x ≤ 1`. A blank column is **omitted from the payload**, not sent as 1, so the backend can record it in `corr_defaulted` and the result can tell an assumed correlation from a measured one |
| `restrict_to_pairs` | boolean | always `true`, since pairs are always present |
| `variants` | Record<mirnaId, NetworkVariantSpec[]> | when ≥1 selected miRNA has ≥1 non-empty variant editor |

Where `NetworkVariantSpec = { shift?: string; modifications?: string[] }` — a variant with neither field is silently dropped; a variant with typed-but-invalid content blocks submission.

`restrict_to_pairs` is not a user-facing option. A pairs run only ever displays
the pair bridges, so scanning the full reference computes ~120k interactions to
keep ~40. The trade-off is that `/result` and the result zip carry only the
pair targets, not the genome-wide table — since pairs are now mandatory, this
is true of **every** network job, so never describe a network job's download as
genome-wide.

### ceRNA pair score

`GET /api/v1/jobs/<id>/network` returns a computed score per pair:

```
score = corr(miRNA,gene) × corr(miRNA,lncRNA) × corr(gene,lncRNA)
        × sqrt((gene_tools / tool_totals.gene) × (lncrna_tools / tool_totals.lncrna))
```

Four rules the UI must not restate differently:

- ⚠️ **`score` on the response is the computed score, not the user's input.** The
  correlations the user pasted come back under `corr`, with `corr_defaulted`
  naming the blanks. The field previously carried the user's own number; that
  meaning is gone.
- **Scores are per bridging miRNA node** (`bridges[]`), because tool counts live
  on edges and each variant is its own node.
- **A pair's headline `score` is the WT node's**, and `null` when WT does not
  bridge the pair. A pair-level score is a claim about the real miRNA, so an
  in-silico variant never sets it; `best_bridge` names the top node either way.
- **Correlations are inherited unchanged by variants**, so within one pair
  `corr_product` is constant and WT-vs-variant differences come entirely from
  `consensus`.

---

## 6. Frontend Architecture (Next.js)

### App Router structure

```
app/
  run/            → single-miRNA wizard (mir-target / mir-lncrna, via ?workflow=)
  network/        → mir-network wizard
  jobs/           → job list
  jobs/[jobId]/   → job status & results (incl. the network graph)
  docs/           → user docs, written as page.mdx (sidebar in components/docs/DocsNav.tsx)
  about/          → static page
  api/v1/jobs/[jobId]/result/download/   → local Route Handler
components/
  wizard/         → shared single-miRNA steps
  wizard-network/ → mir-network steps (incl. NetworkVariantsSection)
  job/            → job-detail views (NetworkGraph, VerificationPanel, tables, Venn/UpSet, …)
  docs/           → docs nav, Callout, TutorialVideo
  layout/         → MainNav
lib/              → API client, domain helpers, constants, types (verification.ts: literature helpers)
stores/           → the two Zustand wizard stores
data/             → per-species miRNA catalogs (JSON)
public/videos/    → tutorial clips (.webm + .vtt captions + .jpg poster)
tutorials/        → Playwright script that records those clips (not in the image)
```

The docs restate rules from this file (the ceRNA score, verification tiers,
TargetScan species, ID formats). When one of those rules changes, update the
matching page under `app/docs`. When the UI of a recorded flow changes,
re-record with `tutorials/` (see its README). `mdx-components.tsx` styles the
Markdown elements; MDX plugins are named as strings in `next.config.ts`
because `next dev` runs Turbopack.

### Backend access

All calls go through `lib/api.ts` using **relative** paths. The `rewrites()` in
`next.config.ts` proxy them server-side to `API_BASE` (server-only, defaults to
`http://127.0.0.1:5001`; set it in `.env.local` for `yarn dev`, and at build time for
`yarn build`, since the rewrites are fixed when the app is built).

* `NEXT_PUBLIC_API_BASE` exists only to **bypass** that proxy for a deployment
  where the API lives on another origin. It is normally unset.
* One path is deliberately excluded from the rewrite and handled by a local
  Route Handler instead, because the rewrite proxy caps upstream at 30 s:
  `/api/v1/jobs/<id>/result/download` (building a large zip). The negative
  lookahead in the rewrite `source` regex implements this — in Next.js,
  `afterFiles` rewrites run *before* dynamic routes, so a plain
  `/api/v1/:path*` would always preempt the handler.
* ⚠️ Never put a long-running call behind a synchronous request. The backend
  API runs a **single** gunicorn worker, so one slow request stalls every
  other user's requests, and any request waiting over 30 s fails at the
  rewrite proxy. Enrichment is therefore a backend task: `POST …/enrichment`
  returns `202` at once and `EnrichmentPanel` polls `GET …/enrichment` every
  3 s while `status` is `queued` / `running` (the same pattern as
  `VerificationPanel`). A missing `status` means a backend older than this,
  whose GET returned only finished results.
* ⚠️ Keep request bodies small. The institutional proxy in front of the public
  site rejects bodies of a few tens of KB with an HTML `413` before they reach
  isoTar (so nothing appears in either container's logs). The enrichment POST
  therefore sends only `{organism, cutoff}` and the backend enriches the job's
  own predicted genes; never send a job's gene list from the browser.
* Image and download URLs are always built same-origin, never with
  `NEXT_PUBLIC_API_BASE`: browsers block mixed-content image loads and
  downloads on an HTTPS page served by an HTTP backend.

### Wizard state

Wizard state is held in **Zustand**, split by workflow family. Both stores are ephemeral — state is not persisted beyond job creation (page refresh resets wizard progress).

**`stores/wizardStore.ts`** — single-miRNA workflows (`mir-target`, `mir-lncrna`).

* `workflow` is synced from the URL param `?workflow=` on every mount — do not rely on Zustand alone for workflow identity
* Canonical fields:
  * `step`, `workflow` — `"mir-target"` | `"mir-lncrna"`
  * `species`, `humanReference` — `humanReference` (`hg19` | `hg38`) is required only for `9606`.
    Both stores start on `9606` / `hg38`, shown selected on the Species step (a visible default,
    §7.3); switching back to human from another species reselects `hg38`
  * `mirnaId`, `preId`
  * `useCustomMirnaSeq`, `customMirnaSeq`, `customMirnaName` — custom-sequence mode; when on, `preId` is not submitted and the Operation step is skipped
  * `operationSubstep` (`"shift" | "modification"`), `modifications: ModificationInput[]`, `shiftLeft`, `shiftRight` — the raw operation editor state. There is **no** single `operation` field; the operation type is derived by `evaluateOperationState` (`lib/operation.ts`)
  * `tools`
  * `targetGeneIds` — free-text string; newline- or comma-separated gene labels (e.g. `TP53`) or Ensembl gene / transcript IDs (e.g. `ENSG00000141510`, `ENST00000269305`; `FBgn`/`FBtr`, `WBGene` for fly and worm) for `mir-target` — RefSeq IDs are rejected by `findMalformedTargets` and `toJobPayload`, or Ensembl / FlyBase / WormBase IDs for `mir-lncrna`
  * `config` — `{ cores, maxRuntime, outputFormat }`
* ⚠️ There is exactly **one** store instance for both single-miRNA workflows, so
  switching workflows carries state across and can clobber it. This is a known
  defect with a recorded analysis and recommendation — read `TODO.md` before
  touching `setWorkflow`, `StepTools`' pruning effect, or `targetGeneIds`.

**`stores/networkWizardStore.ts`** — `mir-network` workflow.

* Canonical fields:
  * `species`, `humanReference` — start on `9606` / `hg38`, as in the single-miRNA store
  * `selectedMirnas: string[]`
  * `preIds: Record<mirnaId, preId>` — only populated for miRNAs mapping to >1 precursor
  * `variants: Record<mirnaId, NetworkVariantEditor[]>` — sparse; WT is implicit and never appears here. Each editor holds `{ key, shiftLeft, shiftRight, rows }`; `toJobPayload` serializes it to the backend's `NetworkVariantSpec[]` via `evaluateOperationState` (the shared validator used by the single-miRNA Operation step).
  * `step`, `pairsText`, `cores` — there is **no** `tools` field; the tool set is
    derived from `species` in `toJobPayload` via `networkToolsForSpecies`
  * `invalidPairTargets` — gene / lncRNA IDs that `/api/v1/targets/validate`
    rejected, recorded by `StepPairs` so `toJobPayload` refuses them too. An
    unknown gene would 400 at submit anyway; an unknown lncRNA is *accepted* and
    then bridges nothing, so the pair vanishes from the result unexplained —
    which is the whole reason the step validates up front
* Deselecting a miRNA prunes both its `preIds` entry and its `variants` entry, so submission never carries orphan data.

Both stores expose `toJobPayload()`, which is the **single validation gate**
before `POST /api/v1/jobs`: it returns `null` rather than a partial payload
whenever the run is not submittable. Keep new validation there, not only in a
step component, so a user who jumps back to Review cannot bypass it.

The Select Target card, the Network miRNA step and the Pairs step offer
**Load example …** buttons (`targetExampleSet` in `lib/targets.ts`,
`exampleMirna` in `lib/networkExample.ts`, `examplePairs` in `lib/pairs.ts`),
human only. Every entry was checked against the backend reference and in real
jobs for non-empty results — rerun that check before changing a list. The
Network examples are a matched set for hg38 (hsa-miR-101-3p, precursor
hsa-mir-101-1, one 6:U|A variant, applied by the store's `applyMirnaExample`;
eight pairs that all bridge it, the same inputs as the server's demo network
job) and carry ILLUSTRATIVE correlations, fixed numbers labelled as such in the
UI, two left blank to show the default. hg19 keeps the older five-pair set
without correlations and has no miRNA example.

Shared domain logic lives in `lib/` and is deliberately shared between the two
wizards so they cannot drift from each other or from the backend —
`operation.ts` (`evaluateOperationState`), `shift.ts` (`resolveShiftedMature`,
mirroring the backend's `apply_shift`), `targets.ts`, `pairs.ts`. Reuse these
rather than writing a second parser or validator.

⚠️ LLMs must not introduce parallel state systems.

---

### Runtime estimate

`components/wizard/RuntimeEstimate.tsx` posts the job as configured so far to
`POST /api/v1/jobs/estimate` (backend >= 0.3.41; a 404 or error just hides the
panel) and shows rough compute time: per tool and in total in the miR-Target /
miR-LncRNA Configuration step, total only in the Network Configuration step,
and a one-line `compact` form in both Review steps. `lib/runtime.ts` builds the
body from the stores (`wizardEstimatePayload`, `networkEstimatePayload`: genome
resolved as in `toJobPayload`, variant and target counts, pairs always
restricting) and formats durations coarsely (`formatRoughDuration`: "under a
minute", "about 10 min", "about 1.5 h"). When no target is given and the total
exceeds `LONG_JOB_SECONDS` (1 h) the panel suggests Select Target and shows the
total without RNAhybrid. The estimate is advisory: it never gates Next or Run,
and the panel re-fetches (debounced) whenever the serialised payload changes.

## 7. UX Rules (Strict)

LLM-generated UI code MUST follow these rules:

1. **Progressive disclosure**

   * Advanced configuration is collapsed by default
2. **Explicit confirmation**

   * Review & Run step is mandatory
3. **No silent defaults**

   * Defaults must be visible or documented
4. **Biology-aware language**

   * Avoid generic terms like “input data” when “miRNA” is correct

---

## 8. Results Model (Read-Only)

Results are:

* Job-scoped
* Read-only
* Structured into:

  * Summary
  * Predicted targets
  * Enrichment

LLMs must not mutate or reinterpret results client-side.

### How the job page renders them

`JobStatus` polls `GET /api/v1/jobs/<id>` until a terminal status
(`succeeded` / `failed` / `killed`), then mounts `JobResults`. A succeeded job
may carry `warnings` (`JobWarning[]`), shown as alerts above the results —
`variant_not_applied` marks an older job whose requested shift/modification
never ran (the backend once skipped a mismatched base silently), so its
results are wild type; `targetscan_wrong_species` marks a non-human job whose
TargetScan ran on human data (before per-species datasets), so its TargetScan
targets are human genes. Never hide or soften these. A job with `demo: true`
is one of the server's registered demo jobs (`GET /api/v1/jobs/demo`, listed
on the home page as "View demo results"; registered in the backend with
`python3.6 -m app_v1.demo_jobs mark`): shared by every visitor and read-only
on the backend, which answers 409 to delete, kill, enrichment and verification.
`JobStatus` shows a "Demo job" banner with a "Run your own" link and passes
`readOnly` down to `JobResults` → `EnrichmentPanel` / `NetworkPanel` →
`VerificationPanel`, which then show what was computed and hide the run
buttons. Never hard-code demo job ids in the frontend; they are per server.
What it shows is workflow-dependent:

* `mir-network` → `NetworkPanel` / `NetworkGraph` (Cytoscape + klay) only, no
  tabs. Filtering is by **ceRNA score**, not by edge tool count: the score
  already folds in tool agreement on both sides, so a separate consensus-k
  threshold would leave the graph disagreeing with the scores in the table.
  Below the pair table sits `VerificationPanel` (see *Literature verification*
  below)
* otherwise → a **Predicted Targets** tab (`PredictedGenesTable`, plus
  `VennDiagram` / `UpSetPlot` / `ConsensusHistogram` when the backend returns
  `venn`), and an **Enrichment** tab only when `enrichmentOrganismForGenome`
  resolves and the workflow is not `mir-lncrna` (Enrichr's gene-set libraries
  are protein-coding genes).

  The target table (and `CompareTable`) shows gene label, Ensembl gene and
  Ensembl transcript, and **hides `gene_id`** — the RefSeq record the tools
  scored for `mir-target` — which stays in the CSV download. Rows come from
  the backend's result schema 3 (`ensembl_gene` / `ensembl_transcript`,
  `'|'`-joined when several, `null` when none; a `mir-lncrna` row has the
  transcript as `gene_id` and a symbol only when Ensembl gives one). Against
  an older backend the fields are absent and the tables fall back to the
  `gene_id` column (`hasEnsemblIds`, `components/job/TargetIds.tsx`). Since
  one gene has several RefSeq isoforms, repeated labels are expected rows,
  not duplicates. A job with a shift or modification ran the wild type
  and each variant as separate records, which the backend never merges: the
  `/result` response lists them in `sequences` and shows the WT records by
  default. When there is more than one, `JobResults` mounts `SequenceSelector`
  above the table; picking a record re-queries the table and the Venn/UpSet
  for that record only (`sequence` parameter). While a variant is shown,
  "Compare with WT" at the right of the table's filter row (the tables'
  `action` prop; "Back to variant" returns) swaps the table for
  `CompareTable` (`view=compare`), which classifies every target as shared /
  gained / lost / changed. "Lost" is worded as "no longer predicted", never as
  evidence of no binding. Enrichment of the job's own genes uses the WT
  records (`EnrichmentRunRequest.sequence` can name another record).

### Literature verification (mir-network only)

A succeeded network job can be checked against PubMed through the backend's
`/api/v1/jobs/<id>/verification` endpoints (`lib/api.ts`:
`getVerificationConfig`, `runVerification`, `getVerification`,
`getVerificationDownloadUrl`; types under *Literature verification* in
`lib/types.ts`; helpers in `lib/verification.ts`). `VerificationPanel` owns the
whole lifecycle — config discovery, the run dialog, polling every 3 s while
`queued`/`running`, the triplet table and the per-triplet detail modal — and
reports a succeeded result upward through `onResult`, which `NetworkPanel` uses
for the **Literature** column of the pair table and the highlighted bridges of
the graph. Rules:

* **Show only what the deployment can do.** `GET /api/v1/verification/config`
  says whether the feature is enabled (NCBI key present), whether model review
  is available (gateway configured), and which genomes and tissue presets are
  accepted. The run button is hidden when disabled or the job's genome is not
  listed; the model-review checkbox is disabled, with the reason, when no
  gateway exists. Never hard-code the tissue list — it comes from the config.
  In the compose deployment those secrets (`NCBI_API_KEY`, `NCBI_EMAIL`,
  `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN`) reach the backend through the
  git-ignored `.env` next to `docker-compose.yml` (`env_file:`, optional;
  start from the tracked `.env.template`). Never read them in the frontend.
* **One triplet = one pair × one bridge miRNA**, keyed to the network by
  `gene_id` (RefSeq), `mirna_node` (miRNA node id, variants included) and
  `lncrna_id` (Ensembl transcript) — `pairKey` / `tripletKey` in
  `lib/verification.ts`. Row ids are the rank; the JSON carries them as numbers
  and the verdict rows as strings, so always compare through `tripletId()`.
  Other row fields are mixed the same way (`arms_supported`, `same_paper_hit`,
  scores, `bridge_is_variant`) — go through the helpers, not raw comparisons.
  Every `<arm>_note` (and the optional `same_paper_note`, missing from results
  made before it existed) is `n=<count>; <year> <journal>: <title>` of the
  first record — `parseNote()` splits it. The table shows these citations by
  default in a second row per triplet (`LiteratureRow`, "Show citations"
  toggle) so the chip columns stay narrow: one representative record per
  search plus the papers the model read, never the full hit list.
* **Tiers are disease context, not strength.** Arm tier 1 = both symbols with
  the tissue's cancer terms, 2 = with any cancer term, 3 = symbols alone,
  `none`, or `unsearchable` when the lncRNA has no HGNC symbol (its Ensembl id
  never appears in abstracts — unknown, never "unsupported"). `triplet_tier` is
  the worst arm when all three hit, else `partial`/`none`. Only `same_paper_hit`
  points at one record naming the whole axis, and only a model verdict of
  `reported_interaction` with its quoted sentence says the paper reports it.
  Keep the "How to read" box in the panel consistent with the backend README.
* **The graph highlights, it does not filter.** `supportedEdgeIds` marks the
  bridges with a same-paper record or a reported-interaction verdict; the score
  slider stays the only filter so the drawn graph still agrees with the table.
* Polling goes through the normal rewrite proxy (each call is quick); the
  TSV download is a same-origin link like the result zip.

Two result-rendering details that are easy to break:

* `progress.tools_status` may arrive as a per-poll snapshot covering only the
  active tool, so `lib/toolProgress.ts` **accumulates** it across polls to keep
  finished tools' timings. Per tool, `elapsed` is the real time costed;
  `started_at`/`finished_at` only bracket the work and span other tools' runs.
* Tracked job IDs live in `localStorage` (`lib/jobStorage.ts`, key
  `isotar.job_ids`) — the job list is per-browser, not server-side.
  The one exception is the server's demo jobs: `/jobs` lists them first for
  every visitor from `GET /api/v1/jobs/demo` (never stored in the browser,
  listed once if the browser also tracks one), tagged "Demo" before the
  workflow tag and without Query Status, Kill or Remove; the job page hides
  "Remove from List" for them. A failed demo listing leaves the browser's own
  jobs unaffected.

---

## 9. Error Handling Philosophy

Errors should be:

* Explicit
* Actionable
* Job-scoped

Examples:

* Invalid miRNA ID
* Tool incompatibility
* Job execution failure

⚠️ Never hide failures behind generic messages.

