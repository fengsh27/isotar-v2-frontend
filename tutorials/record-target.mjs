// Records the three miR-Target tutorial clips shown on /docs/mir-target by
// driving a running isoTar 2 site with Playwright:
//
//   target-setup       the wizard, from species to Review & Run
//   target-results     the demo job's predicted targets and Compare with WT
//   target-enrichment  the demo job's enrichment: databases, terms, dotplot
//
// The setup clip enters the inputs of the server's miR-Target demo job
// (hsa-let-7a-5p, precursor hsa-let-7a-1, seed edit 3:A|G, all six tools) and
// stops on Review without starting the job; the other two clips open that demo
// job, whose enrichment has already run. So recording submits nothing and waits
// for nothing. Settings and output files: see clip.mjs.
//
// Usage:  npm install && npm run record:target
//         node record-target.mjs setup|results|enrichment   (one clip)
//         JOB_ID=<job id> node record-target.mjs results     (another job)

import { BASE, demoJobId, runRecording, sleep, startClip } from "./clip.mjs";

const MIRNA = "hsa-let-7a-5p";
const PRECURSOR = "hsa-let-7a-1 (MI0000060)";
const TOOLS = ["miRanda", "miRmap", "TargetScan", "RNAhybrid", "PITA", "DMISO"];
// HMGA2 is a classic let-7 target, predicted by five tools for the wild type.
// LIN28A is predicted by five tools for the wild type and by none for the seed
// variant, so it reads cleanly as "lost" (HMGA2's isoforms split into lost and
// gained, which is confusing in a short clip).
const KNOWN_TARGET = "HMGA2";
const LOST_TARGET = "LIN28A";

async function recordSetup(browser) {
  const clip = await startClip(browser);
  const { page } = clip;
  await page.goto(`${BASE}/run?workflow=mir-target&new=1`, { waitUntil: "domcontentloaded" });
  const species = page.getByRole("combobox", { name: "Species" });
  await species.waitFor();
  await clip.say("miR-Target predicts the genes a miRNA targets with several tools, and shows where the tools agree.", 3500);

  await clip.moveTo(species);
  await clip.say("Step 1: the species. Human on hg38 is selected for you; change it if your data use another.", 3000);
  await clip.moveTo(page.getByRole("radio", { name: "hg38" }));
  await sleep(500);
  await clip.click(page.getByRole("button", { name: "Next: miRNA" }));

  const filter = page.getByPlaceholder(/Type to filter/);
  await filter.waitFor();
  await clip.say("Step 2: pick the miRNA from the catalog. Type part of its name to filter.");
  await clip.type(filter, "let-7a-5p", 70);
  await clip.click(page.getByRole("button", { name: MIRNA, exact: true }));
  const precursor = page.getByRole("combobox", { name: "Precursor record" });
  await clip.moveTo(precursor);
  await precursor.selectOption({ label: PRECURSOR });
  await clip.say("let-7a-5p comes from three precursors; choose the one to build variants on.", 3000);
  await clip.moveTo(page.getByRole("heading", { name: "miRNA Summary" }));
  await clip.say("The summary shows the mature sequence and where it sits on its precursor.");
  await clip.moveTo(page.getByRole("button", { name: "Custom Sequence" }));
  await clip.say("Or choose Custom Sequence to paste your own mature sequence (17–30 nt).");
  await clip.click(page.getByRole("button", { name: "Next: Operation" }));

  await page.getByRole("spinbutton", { name: "Left Shift" }).waitFor();
  await clip.moveTo(page.getByRole("spinbutton", { name: "Left Shift" }));
  await clip.say("Step 3 (optional): shift the mature sequence along its precursor, or change single bases.", 3000);
  await clip.click(page.getByRole("button", { name: "Next: Modification" }));
  await clip.click(page.getByRole("button", { name: "+ Add modification" }));
  const row = page.getByRole("row").nth(1);
  await clip.type(row.getByRole("spinbutton"), "3", 120);
  const base = row.getByRole("combobox");
  await clip.moveTo(base);
  await base.selectOption("G");
  await sleep(600);
  await clip.say("Here: A→G at position 3, in the seed. The wild type is always predicted too, so the variant can be compared with it.", 4000);
  await clip.click(page.getByRole("button", { name: "Next: Prediction Tools" }));

  await page.getByRole("heading", { name: "Select Prediction Tools" }).waitFor();
  await clip.say("Step 4: choose the prediction tools. Targets that several tools agree on are more reliable.", 3000);
  for (const tool of TOOLS) {
    await clip.moveTo(page.getByRole("cell", { name: tool, exact: true }));
    await page.getByRole("checkbox", { name: tool, exact: true }).check();
    await sleep(300);
  }
  await clip.poster("target-setup");
  await sleep(800);
  await clip.click(page.getByRole("button", { name: "Next: Configuration" }));

  const estimate = page.getByText("Estimated runtime:").first();
  await estimate.waitFor();
  await sleep(800);
  await clip.moveTo(estimate);
  await clip.say("Step 5: the estimate shows rough compute time per tool. Genome-wide, RNAhybrid takes most of it.", 3500);

  await clip.click(page.getByRole("button", { name: /Select Target \(optional\)/ }));
  await clip.click(page.getByRole("button", { name: "Load example genes" }));
  await clip.click(page.getByRole("button", { name: "Check Validation" }));
  await page.getByText(/\d+ found/).waitFor();
  await sleep(800);
  await clip.say("Select Target limits the run to genes you name: labels or Ensembl IDs. Check Validation shows what each one matched.", 4000);
  await page.getByText("with the target filter").first().waitFor();
  await clip.moveTo(page.getByText("Estimated runtime:").first());
  await clip.say("With these ten genes the estimate drops to minutes.");
  await clip.click(page.getByRole("button", { name: "Clear", exact: true }));
  await sleep(1500);
  await clip.say("We clear it: enrichment needs a genome-wide prediction.");
  await clip.click(page.getByRole("button", { name: "Next: Review & Run" }));

  const start = page.getByRole("button", { name: "Start Job" });
  await start.waitFor();
  await sleep(800);
  await clip.moveTo(page.getByText("Modification:", { exact: true }));
  await clip.say("Step 6: review exactly what will be submitted.");
  await clip.moveTo(start);
  await clip.say("Start Job submits it. The job runs in the background; keep its page's link to come back.", 3500);
  await sleep(800);
  await clip.finish("target-setup");
}

async function recordResults(browser, jobId) {
  const clip = await startClip(browser);
  const { page } = clip;
  await page.goto(`${BASE}/jobs/${jobId}`, { waitUntil: "domcontentloaded" });
  await page.getByText("Consensus — targets by tool agreement").waitFor({ timeout: 60000 });
  await sleep(2000);

  await clip.moveTo(page.getByRole("alert", { name: "Demo job" }));
  await clip.say("This is the site's demo job: the setup you just saw, already finished.");
  await clip.moveTo(page.getByText("Consensus — targets by tool agreement"));
  await clip.say("Consensus: how many targets at least 1, 2, 3 … of the tools predict.");
  await clip.moveTo(page.getByText("Tool overlap (UpSet)"));
  await clip.say("The UpSet plot shows which tools agree: each column is one combination of tools.", 3500);

  await clip.moveTo(page.getByRole("columnheader", { name: /ENSEMBL GENE/ }));
  await clip.say("One row per target transcript, sorted by how many tools predict it.");
  const search = page.getByRole("textbox", { name: /Filter by gene label, Ensembl ID, gene name or tool/ });
  await clip.type(search, KNOWN_TARGET, 90);
  await sleep(1500);
  await clip.moveTo(page.getByRole("row", { name: new RegExp(`^\\d+ ${KNOWN_TARGET} `) }).first());
  await clip.say(`Search by gene label, Ensembl ID, gene name or tool. ${KNOWN_TARGET}, a classic let-7 target, is predicted by five tools.`, 4000);
  await clip.click(page.getByRole("button", { name: "clear input" }));
  await sleep(1000);

  await clip.click(page.getByRole("button", { name: /^modified 3:A\|G$/ }));
  await sleep(2000);
  await clip.say("A job with a variant has one record per sequence. Pick the variant to see its own targets.", 3500);
  await clip.click(page.getByRole("button", { name: "Compare with WT" }));
  const lost = page.getByRole("button", { name: /^Lost / });
  await lost.waitFor();
  await sleep(1500);
  await clip.moveTo(lost);
  await clip.poster("target-results");
  await clip.say("Compare with WT classes every target as shared, gained, lost or changed.");
  const compareSearch = page.getByRole("textbox", { name: /Filter by gene label, Ensembl ID or gene name/ });
  await clip.type(compareSearch, LOST_TARGET, 90);
  await sleep(1500);
  await clip.moveTo(page.getByRole("row", { name: new RegExp(`^\\d+ ${LOST_TARGET} `) }).first());
  await clip.say(`${LOST_TARGET}, predicted by five tools for the wild type, is no longer predicted for the seed variant.`, 3500);
  await clip.moveTo(page.getByRole("button", { name: "Back to variant" }));
  await clip.say("\"Lost\" means no longer predicted, not proven unbound. Back to variant returns to its table.", 3500);

  await clip.moveTo(page.getByRole("button", { name: "Download Results (.zip)" }));
  await clip.say("Download every prediction as a zip.");
  await clip.click(page.getByRole("tab", { name: "Enrichment" }));
  await page.getByText(/Enrichment computed across/).waitFor();
  await sleep(1000);
  await clip.say("On your own job, Run Enrichment Analysis starts enrichment; this demo's has already run.", 3500);
  await clip.finish("target-results");
}

async function recordEnrichment(browser, jobId) {
  const clip = await startClip(browser);
  const { page } = clip;
  await page.goto(`${BASE}/jobs/${jobId}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "Enrichment" }).click();
  const tabs = page.getByRole("tablist", { name: "Enrichment databases" });
  await tabs.waitFor({ timeout: 60000 });
  await sleep(1500);

  await clip.moveTo(page.getByText(/Enrichment computed across/));
  await clip.say("The summary records how many genes went in, the organism and the cutoff.", 3000);
  await clip.moveTo(tabs);
  await clip.poster("target-enrichment");
  await clip.say("Each tab is one database. Terms are listed most significant first.", 3000);

  const tabList = tabs.getByRole("tab");
  if ((await tabList.count()) > 3) {
    await clip.click(tabList.nth(3)); // KEGG
    await sleep(1200);
    await clip.say("Switch tabs to see another database's terms.");
  }
  await clip.moveTo(page.getByRole("columnheader", { name: "Genes" }));
  await clip.say("The Genes column lists the predicted targets behind each term.");

  const dotplot = page.getByRole("img", { name: "Enrichment dotplot" });
  if (await dotplot.count()) {
    await clip.moveTo(dotplot);
    await clip.say("The dotplot shows the top GO Biological Process terms: further right is more significant, a bigger dot means more genes.", 4000);
  }
  await clip.say("Enrichment uses the wild type's genes. On your own job you can re-run it with another cutoff.", 3500);
  await clip.finish("target-enrichment");
}

const mode = process.argv[2] ?? "all";
if (!["all", "setup", "results", "enrichment"].includes(mode)) {
  throw new Error(`unknown clip "${mode}" (use setup, results, enrichment or nothing)`);
}
await runRecording(async (browser) => {
  if (mode === "all" || mode === "setup") await recordSetup(browser);
  if (mode === "setup") return;
  const jobId = await demoJobId("mir-target");
  console.log(`  results from job ${jobId}`);
  if (mode === "all" || mode === "results") await recordResults(browser, jobId);
  if (mode === "all" || mode === "enrichment") await recordEnrichment(browser, jobId);
});
