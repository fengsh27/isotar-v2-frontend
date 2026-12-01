"use client";

import { useRef, useState } from "react";
import { Accordion, AccordionItem, Alert, Button, Chip, Input, Textarea } from "@heroui/react";

import { validateTargets } from "@/lib/api";
import { MAX_CORES_PER_JOB, SPECIES_OPTIONS } from "@/lib/constants";
import {
  findMalformedTargets,
  findRefSeqTargets,
  geneTargetExamples,
  parseTargets,
  targetExampleSet,
} from "@/lib/targets";
import { wizardEstimatePayload } from "@/lib/runtime";
import type { TargetValidationResult } from "@/lib/types";
import { useWizardStore } from "@/stores/wizardStore";
import { RuntimeEstimate } from "@/components/wizard/RuntimeEstimate";

const MAX_TARGETS = 100;

const MATCH_LABEL: Partial<Record<NonNullable<TargetValidationResult["matched_by"]>, string>> = {
  symbol: "gene label",
  ensembl_gene: "Ensembl gene",
  ensembl_transcript: "Ensembl transcript",
  accession: "RefSeq",
  // lncRNA validation
  transcript: "transcript",
  gene: "gene",
};

/** Gene: "Ensembl gene → TP53 · 25 RefSeq isoforms". lncRNA: "gene label →
 *  ENSG00000251562 (MALAT1) · 73 transcripts". Or the backend's reason. */
function describeResolution(r: TargetValidationResult): string {
  if (!r.valid) return r.reason || "not found";
  const parts = [r.matched_by ? MATCH_LABEL[r.matched_by] ?? r.matched_by : "found"];
  if (r.genes?.length) {
    // lncRNA: name the gene id(s) the token selects, with the symbol when the
    // token itself was not the symbol.
    const ids = r.genes.join(", ");
    parts[0] += ` → ${ids}${r.symbol && r.matched_by !== "symbol" ? ` (${r.symbol})` : ""}`;
  } else if (r.symbol) {
    parts[0] += ` → ${r.symbol}`;
  }
  if (r.refseq_count !== undefined) {
    parts.push(`${r.refseq_count} RefSeq isoform${r.refseq_count === 1 ? "" : "s"}`);
  }
  if (r.transcript_count !== undefined) {
    parts.push(`${r.transcript_count} transcript${r.transcript_count === 1 ? "" : "s"}`);
  }
  return parts.join(" · ");
}

export function StepConfig() {
  const cores = useWizardStore((state) => state.config.cores);
  const maxRuntime = useWizardStore((state) => state.config.maxRuntime);
  const outputFormat = useWizardStore((state) => state.config.outputFormat);
  const setCores = useWizardStore((state) => state.setCores);
  const setMaxRuntime = useWizardStore((state) => state.setMaxRuntime);
  const setOutputFormat = useWizardStore((state) => state.setOutputFormat);
  const targetGeneIds = useWizardStore((state) => state.targetGeneIds);
  const setTargetGeneIds = useWizardStore((state) => state.setTargetGeneIds);
  const workflow = useWizardStore((state) => state.workflow);
  const species = useWizardStore((state) => state.species);
  const humanReference = useWizardStore((state) => state.humanReference);
  // Inputs of the runtime estimate that this step does not otherwise show.
  const wizardTools = useWizardStore((state) => state.tools);
  const useCustomMirnaSeq = useWizardStore((state) => state.useCustomMirnaSeq);
  const customMirnaSeq = useWizardStore((state) => state.customMirnaSeq);
  const modifications = useWizardStore((state) => state.modifications);
  const shiftLeft = useWizardStore((state) => state.shiftLeft);
  const shiftRight = useWizardStore((state) => state.shiftRight);
  const next = useWizardStore((state) => state.next);
  const back = useWizardStore((state) => state.back);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [validationResults, setValidationResults] = useState<
    TargetValidationResult[] | null
  >(null);
  const [validationError, setValidationError] = useState("");

  function resetValidation() {
    setValidationResults(null);
    setValidationError("");
  }

  // Clear stale results whenever the target text changes, so what's displayed
  // always reflects the current input.
  function handleTargetsChange(value: string) {
    setTargetGeneIds(value);
    resetValidation();
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = (ev.target?.result as string) ?? "";
      setTargetGeneIds(text.trim());
      resetValidation();
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  const isLncrnaWorkflow = workflow === "mir-lncrna";
  const targetType: "gene" | "lncrna" = isLncrnaWorkflow ? "lncrna" : "gene";
  const supportsTargets = workflow === "mir-target" || isLncrnaWorkflow;

  // Genome for the validation request, derived the same way as StepReview:
  // human uses the chosen hg19/hg38, other species map to their genome code.
  const genome =
    species === "9606"
      ? humanReference || "hg38"
      : SPECIES_OPTIONS.find((o) => o.value === species)?.genome ?? "hg38";

  async function checkValidation() {
    const list = parseTargets(targetGeneIds);
    if (list.length === 0) return;
    setIsChecking(true);
    setValidationError("");
    try {
      const res = await validateTargets(list, genome, targetType);
      setValidationResults(res.results);
    } catch (err) {
      setValidationResults(null);
      setValidationError(
        err instanceof Error ? err.message : "Validation request failed. Please try again.",
      );
    } finally {
      setIsChecking(false);
    }
  }

  const exampleSet = targetExampleSet(genome, targetType);
  const exampleText = exampleSet ? exampleSet.ids.join("\n") : "";
  const showsExample = !!exampleSet && targetGeneIds.trim() === exampleText;

  const ex = geneTargetExamples(genome);
  const exampleIds = [ex.geneId, ex.transcriptId].filter(Boolean).join(" / ");
  const targetCopy = isLncrnaWorkflow
    ? {
        sectionTitle: "Select Target (optional)",
        sectionSubtitle:
          "Filter by gene label (e.g. MALAT1), Ensembl gene ID (e.g. ENSG00000251562) or transcript ID (e.g. ENST00000534336)",
        textareaLabel: "Gene Labels / Ensembl IDs",
        placeholder: "MALAT1\nENSG00000251562\nENST00000534336",
        description: `One target per line (or comma-separated). Gene labels (e.g. MALAT1, NEAT1), Ensembl gene IDs (e.g. ENSG00000251562) or transcript IDs (e.g. ENST00000534336). A gene label or gene ID selects every transcript of the gene; a transcript ID selects only that isoform. Only lncRNAs with an official symbol can be given by label; the rest need their Ensembl ID. Up to ${MAX_TARGETS} targets. Leave blank to run against all predicted targets.`,
        malformedTitleSuffix: "look like a gene label or an Ensembl / FlyBase / WormBase ID",
        notFoundHint:
          "Remove or replace not-found targets before continuing. Only gene labels and Ensembl transcript / gene IDs present in this species' lncRNA reference are accepted; an lncRNA without an official symbol must be given by its Ensembl ID.",
      }
    : {
        sectionTitle: "Select Target (optional)",
        sectionSubtitle: `Filter by gene label (e.g. ${ex.symbol}) or Ensembl ID (e.g. ${ex.geneId})`,
        textareaLabel: "Gene Labels / Ensembl IDs",
        placeholder: [ex.symbol, ex.geneId, ex.transcriptId].filter(Boolean).join("\n"),
        description: `One target per line (or comma-separated). Gene labels (e.g. ${ex.symbol}) or Ensembl IDs (e.g. ${exampleIds}). A gene label or gene ID selects every RefSeq isoform of the gene; a transcript ID selects only its exact RefSeq equivalent. Up to ${MAX_TARGETS} targets. Leave blank to run against all predicted targets.`,
        malformedTitleSuffix: "look like a gene label or Ensembl ID",
        notFoundHint:
          "Remove or replace not-found targets before continuing. Only gene labels and Ensembl gene / transcript IDs present in this species' reference are accepted.",
      };

  const targetCount = parseTargets(targetGeneIds).length;
  const malformedTargets = findMalformedTargets(targetGeneIds, targetType);
  // RefSeq accessions get their own message; the generic one would not say why.
  const refseqTargets = isLncrnaWorkflow ? [] : findRefSeqTargets(targetGeneIds);
  const otherMalformed = malformedTargets.filter((t) => !refseqTargets.includes(t));
  const tooManyTargets = targetCount > MAX_TARGETS;
  const validCount = validationResults?.filter((r) => r.valid).length ?? 0;
  const invalidCount = (validationResults?.length ?? 0) - validCount;
  // Block advancing while any target is known-bad: either it fails the local
  // shape check, or the backend just told us it isn't in the reference. We
  // can't know about not-found without a Check Validation click, but any
  // known invalidity is enough to gate the Next button.
  const hasInvalidTargets = malformedTargets.length > 0 || invalidCount > 0;
  // A current backend says what each target resolved to (RefSeq isoform count
  // for genes, gene id(s) and transcript count for lncRNAs); older backends
  // return only valid / not found, shown as plain chips.
  const hasResolutionDetail = (validationResults ?? []).some(
    (r) => r.refseq_count !== undefined || r.transcript_count !== undefined || r.reason,
  );

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-zinc-900">Configure Job</h2>
        <p className="mt-1 text-sm text-zinc-600">
          Default runtime settings are visible here. Advanced settings stay collapsed until needed.
        </p>
      </div>

      <p className="rounded-xl border border-zinc-200 bg-zinc-50/90 px-4 py-3 text-sm text-zinc-700">
        Visible defaults: <strong>{cores}</strong> cores, runtime{" "}
        <strong>{maxRuntime}</strong>, output format{" "}
        <strong>{outputFormat === "standard" ? "Standard" : "Extended"}</strong>.
      </p>

      <RuntimeEstimate
        payload={wizardEstimatePayload({
          workflow,
          species,
          humanReference,
          tools: wizardTools,
          cores,
          useCustomMirnaSeq,
          customMirnaSeq,
          modifications,
          shiftLeft,
          shiftRight,
          targetGeneIds,
        })}
        suggestTargets={supportsTargets}
      />

      <Accordion variant="splitted">
        <AccordionItem
          key="advanced"
          aria-label="Advanced configuration"
          title="Advanced settings (optional)"
          subtitle="Collapsed by default"
        >
          <div className="space-y-4">
            <Input
              type="number"
              min={1}
              max={MAX_CORES_PER_JOB}
              label="Number of CPU cores"
              description={`1–${MAX_CORES_PER_JOB} per job`}
              value={String(cores)}
              onValueChange={(value) => {
                const parsed = Number(value);
                if (Number.isFinite(parsed) && parsed >= 1 && parsed <= MAX_CORES_PER_JOB) {
                  setCores(Math.trunc(parsed));
                }
              }}
            />

            <Input
              label="Max runtime"
              value={maxRuntime}
              onValueChange={setMaxRuntime}
              placeholder="Default"
            />

            <div className="space-y-2">
              <label htmlFor="output-format" className="text-sm font-medium text-zinc-800">
                Output format
              </label>
              <select
                id="output-format"
                value={outputFormat}
                onChange={(event) =>
                  setOutputFormat(event.target.value === "extended" ? "extended" : "standard")
                }
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900"
              >
                <option value="standard">Standard</option>
                <option value="extended">Extended</option>
              </select>
            </div>
          </div>
        </AccordionItem>
      </Accordion>

      {supportsTargets && (
        <Accordion variant="splitted">
          <AccordionItem
            key="target"
            aria-label="Select targets"
            title={targetCopy.sectionTitle}
            subtitle={targetCopy.sectionSubtitle}
          >
            <div className="space-y-3 pb-2">
              <Textarea
                label={targetCopy.textareaLabel}
                placeholder={targetCopy.placeholder}
                value={targetGeneIds}
                onValueChange={handleTargetsChange}
                description={targetCopy.description}
                variant="bordered"
                classNames={{ inputWrapper: "bg-white" }}
                minRows={4}
              />
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  size="sm"
                  variant="flat"
                  onPress={() => fileInputRef.current?.click()}
                >
                  Upload file (.txt)
                </Button>
                {exampleSet ? (
                  <Button
                    size="sm"
                    variant="flat"
                    isDisabled={showsExample}
                    onPress={() => handleTargetsChange(exampleText)}
                  >
                    {isLncrnaWorkflow ? "Load example lncRNAs" : "Load example genes"}
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="flat"
                  color="primary"
                  isLoading={isChecking}
                  isDisabled={targetCount === 0 || tooManyTargets}
                  onPress={checkValidation}
                >
                  Check Validation
                </Button>
                {targetCount > 0 && (
                  <span
                    className={`text-xs ${
                      tooManyTargets ? "font-medium text-red-600" : "text-zinc-500"
                    }`}
                  >
                    {targetCount} target{targetCount !== 1 ? "s" : ""} entered
                    {tooManyTargets ? ` (max ${MAX_TARGETS})` : ""}
                  </span>
                )}
                {targetGeneIds.trim() && (
                  <Button
                    size="sm"
                    variant="light"
                    color="danger"
                    onPress={() => handleTargetsChange("")}
                  >
                    Clear
                  </Button>
                )}
              </div>
              {showsExample && exampleSet ? (
                <p className="text-xs text-zinc-600">
                  Example {isLncrnaWorkflow ? "lncRNAs" : "genes"}, well-studied and replaceable:{" "}
                  {exampleSet.labels.join(", ")}.
                </p>
              ) : null}
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,text/plain"
                className="hidden"
                onChange={handleFileUpload}
              />
              {tooManyTargets && (
                <Alert
                  color="danger"
                  variant="flat"
                  title={`Too many targets (${targetCount}). The maximum is ${MAX_TARGETS}.`}
                >
                  <span className="text-xs">
                    Remove entries until {MAX_TARGETS} or fewer remain before continuing.
                  </span>
                </Alert>
              )}

              {refseqTargets.length > 0 && (
                <Alert
                  color="danger"
                  variant="flat"
                  title={`RefSeq IDs aren't accepted here (${refseqTargets.length})`}
                >
                  <span className="text-xs">
                    {refseqTargets.slice(0, 5).map((t) => `"${t}"`).join(", ")}
                    {refseqTargets.length > 5 ? ", …" : ""}. Use the gene label
                    (e.g. {ex.symbol}) or its Ensembl gene ID (e.g. {ex.geneId})
                    instead.
                  </span>
                </Alert>
              )}

              {otherMalformed.length > 0 && (
                <Alert
                  color="danger"
                  variant="flat"
                  title={`${otherMalformed.length} ${
                    otherMalformed.length === 1 ? "entry doesn't" : "entries don't"
                  } ${targetCopy.malformedTitleSuffix}`}
                >
                  <span className="text-xs">
                    {otherMalformed.slice(0, 5).map((t) => `"${t}"`).join(", ")}
                    {otherMalformed.length > 5 ? ", …" : ""}. Fix or remove these
                    entries before continuing.
                  </span>
                </Alert>
              )}

              {validationError && (
                <Alert color="danger" variant="flat" title={validationError} />
              )}

              {validationResults && validationResults.length > 0 && (
                <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip size="sm" variant="flat" color="success">
                      {validCount} found
                    </Chip>
                    {invalidCount > 0 && (
                      <Chip size="sm" variant="flat" color="danger">
                        {invalidCount} not found
                      </Chip>
                    )}
                  </div>
                  {hasResolutionDetail ? (
                    <ul className="max-h-60 space-y-1 overflow-y-auto text-xs">
                      {validationResults.map((r, i) => (
                        <li key={`${r.target}-${i}`} className="flex flex-wrap items-baseline gap-x-2">
                          <Chip size="sm" variant="flat" color={r.valid ? "success" : "danger"}>
                            {r.target}
                          </Chip>
                          <span className={r.valid ? "text-zinc-600" : "text-red-700"}>
                            {describeResolution(r)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
                      {validationResults.map((r, i) => (
                        <Chip
                          key={`${r.target}-${i}`}
                          size="sm"
                          variant="flat"
                          color={r.valid ? "success" : "danger"}
                        >
                          {r.target}
                        </Chip>
                      ))}
                    </div>
                  )}
                  {invalidCount > 0 && (
                    <p className="text-xs text-zinc-500">{targetCopy.notFoundHint}</p>
                  )}
                </div>
              )}
            </div>
          </AccordionItem>
        </Accordion>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="flat" onPress={back}>
          Back: Prediction Tools
        </Button>
        <Button
          color="primary"
          onPress={next}
          isDisabled={tooManyTargets || hasInvalidTargets}
        >
          Next: Review &amp; Run
        </Button>
      </div>
    </section>
  );
}
