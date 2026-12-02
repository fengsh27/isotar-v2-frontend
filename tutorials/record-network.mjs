// Records the two miR-Network tutorial clips shown on /docs/mir-network by
// driving a running isoTar 2 site with Playwright:
//
//   network-setup    the wizard with the built-in example, to Review & Run
//   network-results  the demo job: graph, pair table, score, literature
//
// The setup clip uses "Load example miRNA" and "Load example pairs", whose
// inputs (hsa-miR-101-3p, variant 6:U|A, eight pairs with illustrative
// correlations) are those of the server's miR-Network demo job; it stops on
// Review without starting the job. The results clip opens that demo job, whose
// literature verification has already run. So recording submits nothing and
// waits for nothing. Settings and output files: see clip.mjs.
//
// Usage:  npm install && npm run record:network
//         node record-network.mjs setup|results               (one clip)
//         JOB_ID=<job id> node record-network.mjs results      (another job)

import { BASE, demoJobId, runRecording, sleep, startClip } from "./clip.mjs";

// The triplet opened in the results clip: it has a same-paper record and
// "reported interaction" verdicts in the demo job's verification.
const TRIPLET = { gene: "STMN1", lncrna: "MALAT1" };
// Min. ceRNA score to slide to; the demo's wild-type scores run 0.05–0.13,
// so this hides about half of the pairs.
const MIN_SCORE_STEPS = 9; // slider step 0.01

async function recordSetup(browser) {
  const clip = await startClip(browser);
  const { page } = clip;
  await page.goto(`${BASE}/network`, { waitUntil: "domcontentloaded" });
  const species = page.getByRole("combobox", { name: "Species" });
  await species.waitFor();
  await clip.say("miR-Network tests ceRNA hypotheses: does one miRNA bridge your gene–lncRNA pairs?", 3500);
  await clip.moveTo(species);
  await clip.say("Step 1: the species. Human on hg38 is selected for you.");
  await clip.click(page.getByRole("button", { name: "Next: miRNA" }));

  const loadMirna = page.getByRole("button", { name: "Load example miRNA" });
  await loadMirna.waitFor();
  await clip.say("Step 2: exactly one miRNA, picked from the catalog. The pair correlations refer to it.", 3000);
  await clip.click(loadMirna);
  await sleep(1200);
  await clip.moveTo(page.getByText(/^Example: hsa-miR-101-3p/));
  await clip.say("The example is miR-101-3p with one seed variant, compared with the wild type in the same job.", 3500);
  await clip.moveTo(page.getByRole("button", { name: "+ Add variant" }));
  await clip.say("Add shifted or modified variants with + Add variant; each becomes its own node in the network.", 3500);
  await clip.click(page.getByRole("button", { name: "Next: ceRNA Pairs" }));

  const pairsBox = page.getByLabel("Pairs (one per line)");
  await pairsBox.waitFor();
  await clip.moveTo(pairsBox);
  await clip.say("Step 3: one gene–lncRNA pair per line. Gene and lncRNA are required; the three correlations are optional.", 4000);
  await clip.click(page.getByRole("button", { name: "Load example pairs" }));
  await sleep(1500);
  await clip.scrollTo(pairsBox);
  await clip.poster("network-setup");
  await clip.say("The example: eight documented miR-101 targets with well-known lncRNAs. Their correlations are illustrative, not measured.", 4000);
  await clip.moveTo(page.getByRole("cell", { name: "1(default)" }).first());
  await clip.say("'What will be submitted' shows how each line was read. An empty correlation counts as 1.", 3500);
  await clip.say("Every gene and lncRNA is checked against the reference as you type.");
  await clip.click(page.getByRole("button", { name: "Next: Configuration" }));

  const estimate = page.getByText("Estimated runtime:").first();
  await estimate.waitFor();
  await sleep(800);
  await clip.moveTo(estimate);
  await clip.say("Step 4: only your pairs' targets are scanned, so a network job is usually quick.", 3000);
  await clip.click(page.getByRole("button", { name: "Next: Review & Run" }));

  const start = page.getByRole("button", { name: "Start Job" });
  await start.waitFor();
  await sleep(800);
  await clip.moveTo(page.getByText("Tools:", { exact: true }));
  await clip.say("Step 5: every tool available for the species runs, so scores are comparable between jobs.", 3500);
  await clip.moveTo(start);
  await clip.say("Start Job submits it; keep the job page's link to come back to the result.", 3000);
  await sleep(800);
  await clip.finish("network-setup");
}

async function recordResults(browser, jobId) {
  const clip = await startClip(browser);
  const { page } = clip;
  await page.goto(`${BASE}/jobs/${jobId}`, { waitUntil: "domcontentloaded" });
  await page.getByText("Min. ceRNA score").first().waitFor({ timeout: 60000 });
  await page.getByText("Literature verification").first().waitFor({ timeout: 60000 });
  await sleep(2500); // let the graph lay out

  await clip.moveTo(page.getByRole("alert", { name: "Demo job" }));
  await clip.say("This is the site's demo job: the example you just set up, already finished.");
  await clip.moveTo(page.locator("canvas").last());
  await clip.poster("network-results");
  await clip.say("The network shows only the pairs the miRNA bridges: genes, the miRNA and its variant, and lncRNAs.", 3500);
  await clip.moveTo(page.getByText("Edge thickness ∝ tool consensus."));
  await clip.say("Edge thickness shows how many prediction tools agree.");

  await clip.moveTo(page.getByRole("columnheader", { name: "ceRNA score" }));
  await clip.say("Each bridged pair gets a ceRNA score from the correlations and the tool agreement on both sides.", 3500);
  const rac1 = page.getByRole("row", { name: /^RAC1 ENST00000501122 0\.\d+ 0\.\d+variant/ }).first();
  await clip.moveTo(rac1.getByRole("cell").nth(3));
  await clip.say("A pair's score is the wild type's. RAC1 is bridged more strongly by the variant, shown as its best bridge.", 4000);

  const slider = page.getByRole("slider", { name: /Min\. ceRNA score/ });
  await clip.moveTo(slider);
  await clip.say("Raise Min. ceRNA score to hide weaker pairs; the graph and table stay in step.");
  await slider.focus();
  for (let i = 0; i < MIN_SCORE_STEPS; i++) {
    await page.keyboard.press("ArrowRight");
    await sleep(180);
  }
  await sleep(1500);
  await clip.scrollTo(page.getByRole("columnheader", { name: "ceRNA score" }));
  await sleep(1500);
  await clip.scrollTo(slider);
  await page.keyboard.press("Home");
  await sleep(800);

  await clip.moveTo(page.getByRole("heading", { name: "Literature verification" }));
  await clip.say("Literature verification searched PubMed for each axis; highlighted graph edges have a same-paper record or a reported interaction.", 4000);
  const triplet = page
    .getByRole("row", { name: new RegExp(`^\\d+ hsa-miR-101-3p ${TRIPLET.gene} ${TRIPLET.lncrna} `) })
    .first();
  await clip.click(triplet);
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  await sleep(1000);
  await clip.say("Tiers give the disease context of the papers, not evidence strength.", 3000);
  await clip.moveTo(dialog.getByText("reported interaction", { exact: true }).first());
  await clip.say("Only a 'reported interaction' verdict, with its quoted sentence, says a paper reports the axis.", 3500);
  await clip.moveTo(dialog.getByRole("link").first());
  await clip.say("Click a citation to open the paper in PubMed.");
  await clip.click(dialog.getByRole("button", { name: "Close" }).last());
  await sleep(600);

  await clip.moveTo(page.getByRole("button", { name: "Download Results (.zip)" }));
  await clip.say("Download the predictions for your pairs' targets as a zip.");
  await clip.finish("network-results");
}

const mode = process.argv[2] ?? "all";
if (!["all", "setup", "results"].includes(mode)) {
  throw new Error(`unknown clip "${mode}" (use setup, results or nothing)`);
}
await runRecording(async (browser) => {
  if (mode === "all" || mode === "setup") await recordSetup(browser);
  if (mode === "setup") return;
  const jobId = await demoJobId("mir-network");
  console.log(`  results from job ${jobId}`);
  await recordResults(browser, jobId);
});
