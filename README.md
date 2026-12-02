# isotar-v2-frontend

Web frontend for **isoTar 2**, a bioinformatics tool for miRNA-centered target
prediction and downstream enrichment analysis. Built with Next.js (App Router),
HeroUI, Tailwind CSS, and Zustand.

The UI drives the isoTar 2 backend job API: users compose a job through a
wizard, submit it, and monitor the async run to completion. Every job produces
an immutable manifest that fully captures its provenance.

## Workflows

Three analysis workflows, reachable on two routes:

| Workflow | Route | What it does |
|---|---|---|
| miR-Target Prediction | `/run?workflow=mir-target` | Single-miRNA target prediction against the gene (3′ UTR) pool. Optional **Select Target** filter for gene labels or Ensembl (FlyBase / WormBase) gene / transcript IDs; RefSeq IDs are not accepted. |
| miR-LncRNA Prediction | `/run?workflow=mir-lncrna` | Single-miRNA target prediction against the lncRNA pool. Same **Select Target** filter, for lncRNA gene labels or Ensembl (FlyBase / WormBase) gene / transcript IDs. |
| miR-Network Visualization | `/network` | One miRNA against both gene and lncRNA pools, scoring the ceRNA pairs you supply and rendering them as a tripartite Cytoscape network. Supports **variants** (shift and/or modification) so a job can compare WT against one or more variants of that miRNA in a single run. |

The two single-miRNA workflows share one wizard on `/run`, distinguished by
`?workflow=`, and follow a 6-step sequence
(`Species → miRNA → Operation → Tools → Configuration → Review`). Entering a
custom miRNA sequence instead of picking one from the catalog skips the
Operation step.

All three wizards start on *Homo sapiens* / hg38, and offer **Load example …**
buttons (targets, and for miR-Network a miRNA and ceRNA pairs) for human.

`mir-network` is a separate page with its own store and a 5-step sequence
(`Species → miRNA → ceRNA Pairs → Configuration → Review`). It replaces the
Operation step with `ceRNA Pairs` and hosts the variant editor inline with
miRNA selection. Two differences worth knowing:

- **At least one ceRNA pair is required.** Each line is
  `gene, lncRNA, corr(miRNA,gene), corr(miRNA,lncRNA), corr(gene,lncRNA)`; only
  the first two columns are mandatory and a blank correlation scores as 1.
  Gene and lncRNA IDs are checked against the backend's reference as you type.
- **Tools are not selectable.** Every tool available for the species runs, because
  the ceRNA score is computed out of the tools actually run — see
  [`CLAUDE.md`](./CLAUDE.md) §5 for the formula.

### Demo jobs

The home page's "View demo results" menu and the top of `/jobs` list the
server's **demo jobs**: finished jobs shared by every visitor and read-only
(no Remove, Kill or re-run of enrichment / verification). They are registered
on the backend (`python3.6 -m app_v1.demo_jobs mark <job id>`, see the
isoTar-v2 repository) and fetched from `GET /api/v1/jobs/demo`; the frontend
never hard-codes demo job ids. A server with none registered shows no menu.

## Getting started

```bash
yarn dev
# or npm run dev / pnpm dev / bun dev
```

Open [http://localhost:3000](http://localhost:3000).

### Pointing at a backend

The browser only ever makes **relative** API requests; the Next.js rewrites in
`next.config.ts` proxy them server-side to `API_BASE`.

```bash
# .env.local — server-side only, never sent to the browser
API_BASE=http://127.0.0.1:5053
```

It defaults to `http://127.0.0.1:5001` when unset. The rewrites are fixed at
build time, so `yarn build` needs `API_BASE` set too (a `.env.local` covers both). Without a reachable backend
the UI still renders, but job submission and miRNA validation fail.

`NEXT_PUBLIC_API_BASE` is a separate, normally-unset variable that makes the
browser call the API **directly**, bypassing the proxy — only useful for a
deployment where the API lives on another origin. Note that over HTTPS a
cross-origin HTTP backend will have its images and downloads blocked as mixed
content, which is why the dotplot and result-zip URLs are always built
same-origin regardless of this setting.

One endpoint is excluded from the proxy and served by a local Route Handler
under `app/api/v1/jobs/[jobId]/`, because the rewrite proxy caps upstream
requests at 30 s: `…/result/download`. Enrichment needs no exception: the
backend runs it as a background task, and the page polls for its result.

### Running with Docker Compose

`docker-compose.yml` here is the developer variant: it builds the frontend from
this checkout and runs the published backend image. The user-facing compose
file, which pulls both images, lives in the
[isoTar-v2 repository](https://github.com/fengsh27/isoTar-v2) together with
[INSTALL.md](https://github.com/fengsh27/isoTar-v2/blob/main/INSTALL.md); the
same guide is published in the app under `/docs/deployment`.

```bash
cp .env.template .env           # optional: credentials and host settings
docker compose up -d --build
```

`.env` is git-ignored and is passed only to the `backend` service. Without it
the stack still runs; the job page then hides the "Verify against literature"
button (no NCBI key) or disables the model-review option (no gateway token).
The image tags in the compose file must be bumped by hand when a release pair
changes.

## Project structure

```
app/
  run/             single-miRNA wizard (workflow selected via ?workflow=)
  network/         mir-network wizard
  jobs/            job list (tracked per-browser in localStorage)
  jobs/[jobId]/    job status & results (including the network graph)
  docs/            user docs (page.mdx per section)
  about/           static page
  api/v1/…         local Route Handler for the result-zip download (too slow for the proxy)
components/
  wizard/          shared single-miRNA wizard steps
  wizard-network/  mir-network wizard steps (including NetworkVariantsSection)
  job/             job-detail views (NetworkGraph, tables, Venn/UpSet, VerificationPanel, …)
  docs/, layout/   docs navigation and callouts; the top navigation bar
stores/
  wizardStore.ts        single-miRNA wizard state (mir-target, mir-lncrna)
  networkWizardStore.ts mir-network wizard state (incl. per-miRNA variants)
lib/                    shared domain helpers, API client, types
                        (verification.ts: literature-verification helpers)
data/                   per-species miRNA catalogs, code-split by species
public/videos/          tutorial clips shown in the docs
tutorials/              Playwright scripts that record those clips (see its README)
mock_server/            outdated mock backend, kept for reference only
```

Wizard state is ephemeral — a page refresh resets wizard progress. Each store's
`toJobPayload()` is the single gate before submission.

See [`CLAUDE.md`](./CLAUDE.md) for the canonical model of the codebase
(workflows, job manifest, source-of-truth hierarchy, UX rules) that AI
assistants must follow when editing this repo, and [`TODO.md`](./TODO.md) for
analysed-but-unfixed issues — notably that the two single-miRNA workflows
currently share one wizard draft.

## Learn more

- [Next.js Documentation](https://nextjs.org/docs)
- [HeroUI](https://heroui.com/)
- [Cytoscape.js](https://js.cytoscape.org/) — powers the network graph
