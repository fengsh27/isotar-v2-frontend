// Pre-submission runtime estimate: builds the `POST /api/v1/jobs/estimate`
// body from the wizard stores and formats its answer coarsely. The backend
// (app_v1/runtime_estimate.py) owns the model; this file only describes the
// job the user is configuring, as far as the wizard knows it at that point.

import { SPECIES_OPTIONS, networkToolsForSpecies } from "@/lib/constants";
import { evaluateOperationState, type ModificationInput } from "@/lib/operation";
import { parsePairs } from "@/lib/pairs";
import { parseTargets } from "@/lib/targets";
import type { RuntimeEstimate, RuntimeEstimatePayload, WorkflowType } from "@/lib/types";

/** Above this a genome-wide job is "long": the panel suggests a target filter
 *  and shows the total without RNAhybrid. */
export const LONG_JOB_SECONDS = 3600;

/** Resolve the backend genome code the same way the stores' toJobPayload does:
 *  human uses the hg19/hg38 choice, every other species has one fixed code. */
export function genomeFor(species: string, humanReference: string): string | undefined {
  if (species === "9606") return humanReference || undefined;
  return SPECIES_OPTIONS.find((o) => o.value === species)?.genome ?? undefined;
}

/** Coarse wording so the number never looks more precise than the model is:
 *  "under a minute", "about 10 min", "about 1.5 h", "about 2 days". */
export function formatRoughDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "unknown";
  if (seconds < 60) return "under a minute";
  const minutes = seconds / 60;
  if (minutes < 10) return `about ${Math.max(1, Math.round(minutes))} min`;
  if (minutes < 60) return `about ${Math.round(minutes / 5) * 5} min`;
  const hours = minutes / 60;
  if (hours < 48) {
    const rounded = hours < 10 ? Math.round(hours * 2) / 2 : Math.round(hours);
    return `about ${rounded} h`;
  }
  return `about ${Math.round(hours / 24)} days`;
}

export interface WizardEstimateInput {
  workflow: WorkflowType;
  species: string;
  humanReference: string;
  tools: string[];
  cores: number;
  useCustomMirnaSeq: boolean;
  customMirnaSeq: string;
  modifications: ModificationInput[];
  shiftLeft: string;
  shiftRight: string;
  targetGeneIds: string;
}

/** Estimate body for the miR-Target / miR-LncRNA wizard. Null until a tool is
 *  selected (nothing to estimate). Invalid operation rows count as no
 *  variant; the estimate is advisory and must not block the step. */
export function wizardEstimatePayload(s: WizardEstimateInput): RuntimeEstimatePayload | null {
  if (!s.tools.length) return null;
  const payload: RuntimeEstimatePayload = {
    workflow: s.workflow,
    genome: genomeFor(s.species, s.humanReference),
    tools: s.tools,
    cores: s.cores,
    target_count: parseTargets(s.targetGeneIds).length,
  };
  if (s.useCustomMirnaSeq) {
    if (s.customMirnaSeq.trim()) payload.mirna_seq = s.customMirnaSeq.replace(/\s/g, "");
  } else {
    const op = evaluateOperationState(s.modifications, s.shiftLeft, s.shiftRight);
    if (op.isValid) {
      if (op.formattedModifications.length) payload.modifications = op.formattedModifications;
      if (op.shift) payload.shift = op.shift;
    }
  }
  return payload;
}

export interface NetworkEstimateInput {
  species: string;
  humanReference: string;
  cores: number;
  selectedMirnas: string[];
  variants: Record<string, { rows: ModificationInput[]; shiftLeft: string; shiftRight: string }[]>;
  pairsText: string;
}

/** Estimate body for the miR-Network wizard. The tool set is fixed per
 *  species; pairs always restrict the scan, so only their presence matters. */
export function networkEstimatePayload(s: NetworkEstimateInput): RuntimeEstimatePayload | null {
  if (!s.selectedMirnas.length) return null;
  const tools = networkToolsForSpecies(s.species);
  if (!tools.length) return null;
  const variants: Record<string, object[]> = {};
  for (const id of s.selectedMirnas) {
    const specs = (s.variants[id] ?? []).filter((v) => {
      const ev = evaluateOperationState(v.rows, v.shiftLeft, v.shiftRight);
      return ev.isValid && (ev.shift || ev.formattedModifications.length > 0);
    });
    if (specs.length) variants[id] = specs.map(() => ({}));
  }
  const pairs = parsePairs(s.pairsText).pairs.map((p) => ({ gene: p.gene, lncrna: p.lncrna }));
  return {
    workflow: "mir-network",
    genome: genomeFor(s.species, s.humanReference),
    tools,
    cores: s.cores,
    mirna_ids: s.selectedMirnas,
    ...(Object.keys(variants).length ? { variants } : {}),
    pairs,
    restrict_to_pairs: true,
  };
}

/** Seconds the job would take without RNAhybrid, or null when RNAhybrid is
 *  not part of it. Used for the "without RNAhybrid" line on long jobs. */
export function totalWithoutRnahybrid(estimate: RuntimeEstimate): number | null {
  const rows = estimate.tools.filter((t) => t.tool === "RNAhybrid");
  if (!rows.length) return null;
  return estimate.total_seconds - rows.reduce((sum, t) => sum + t.seconds, 0);
}

/** Per-tool seconds summed across pools (a network job runs a tool on both). */
export function secondsByTool(estimate: RuntimeEstimate): { tool: string; seconds: number }[] {
  const order: string[] = [];
  const sums = new Map<string, number>();
  for (const row of estimate.tools) {
    if (!sums.has(row.tool)) order.push(row.tool);
    sums.set(row.tool, (sums.get(row.tool) ?? 0) + row.seconds);
  }
  return order.map((tool) => ({ tool, seconds: sums.get(tool) ?? 0 }));
}
