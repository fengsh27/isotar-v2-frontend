"use client";

import { useEffect, useState } from "react";
import { Alert, Spinner } from "@heroui/react";

import { estimateRuntime } from "@/lib/api";
import { TOOL_OPTIONS } from "@/lib/constants";
import {
  LONG_JOB_SECONDS,
  formatRoughDuration,
  secondsByTool,
  totalWithoutRnahybrid,
} from "@/lib/runtime";
import type { RuntimeEstimate as Estimate, RuntimeEstimatePayload } from "@/lib/types";

interface Props {
  /** The job as configured so far; null hides the panel. */
  payload: RuntimeEstimatePayload | null;
  /** Total only, no per-tool rows (the Network wizard). */
  totalOnly?: boolean;
  /** One-line form for the Review step. */
  compact?: boolean;
  /** Offer the Select Target filter when a genome-wide job is long. Off for
   *  the Network wizard, whose pairs already restrict the scan. */
  suggestTargets?: boolean;
}

const DEBOUNCE_MS = 400;

function toolLabel(tool: string): string {
  return TOOL_OPTIONS.find((o) => o.value === tool)?.label ?? tool;
}

/** Rough compute-time estimate for the job being configured, from
 *  POST /api/v1/jobs/estimate. Renders nothing until the first answer and
 *  nothing at all against a backend without the route. */
export function RuntimeEstimate({ payload, totalOnly = false, compact = false, suggestTargets = false }: Props) {
  // The parent rebuilds `payload` every render; only its content matters, so
  // everything keys on the serialised form. `fetched` holds the answer for the
  // last inputs posted; while the current inputs differ, the previous estimate
  // stays on screen with a spinner (loading is derived, not stored).
  const key = payload ? JSON.stringify(payload) : "";
  const [fetched, setFetched] = useState<{ key: string; estimate: Estimate | null } | null>(null);
  const fetchedKey = fetched?.key ?? "";

  useEffect(() => {
    if (!key || key === fetchedKey) return;
    let active = true;
    const timer = setTimeout(() => {
      estimateRuntime(JSON.parse(key) as RuntimeEstimatePayload)
        .then((result) => {
          if (active) setFetched({ key, estimate: result });
        })
        .catch(() => {
          // Older backend (404) or a transient error: the estimate is
          // advisory, so the panel simply stays away for these inputs and is
          // asked again when they change.
          if (active) setFetched({ key, estimate: null });
        });
    }, DEBOUNCE_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [key, fetchedKey]);

  const estimate = fetched?.estimate ?? null;
  const loading = Boolean(key) && key !== fetchedKey;

  if (!payload || !estimate) return null;

  const total = formatRoughDuration(estimate.total_seconds);
  const isLong = !estimate.filtered && estimate.total_seconds > LONG_JOB_SECONDS;
  const withoutRnahybrid = isLong ? totalWithoutRnahybrid(estimate) : null;
  const historyJobs = Math.max(0, ...estimate.tools.map((t) => t.history_jobs));
  const basisNote =
    estimate.basis === "defaults"
      ? "built-in defaults"
      : `finished jobs on this server${historyJobs ? ` (${historyJobs})` : ""}`;
  const variantNote =
    estimate.sequences > 1 ? ` for ${estimate.sequences} sequences (wild type and variants)` : "";

  if (compact) {
    return (
      <div className="space-y-2">
        <p>
          <strong>Estimated runtime:</strong> {total}
          {estimate.filtered ? " (target filter applied)" : variantNote}
          {loading ? <Spinner size="sm" className="ml-2 align-middle" /> : null}
          <span className="ml-1 text-xs text-zinc-500">
            · compute time only; waiting behind other jobs is not included
          </span>
        </p>
        {isLong && suggestTargets ? (
          <Alert
            color="primary"
            variant="flat"
            title="This job runs genome-wide"
            description="If you already know which genes you care about, go back to Configuration and list them under Select Target: the job then finishes in about a minute."
          />
        ) : null}
      </div>
    );
  }

  const rows = totalOnly ? [] : secondsByTool(estimate);

  return (
    <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/80 px-4 py-3 text-sm text-zinc-700">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p>
          <strong>Estimated runtime:</strong> {total}
          {estimate.filtered ? " with the target filter" : variantNote}
        </p>
        {loading ? <Spinner size="sm" /> : null}
      </div>

      {rows.length ? (
        <ul className="grid gap-x-6 gap-y-1 text-xs text-zinc-600 sm:grid-cols-2">
          {rows.map((r) => (
            <li key={r.tool} className="flex justify-between gap-3">
              <span>{toolLabel(r.tool)}</span>
              <span className="tabular-nums">{formatRoughDuration(r.seconds)}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <p className="text-xs text-zinc-500">
        Rough compute time on this server with {estimate.cores} core{estimate.cores === 1 ? "" : "s"},
        from {basisNote}. Waiting behind other jobs is not included.
        {estimate.filtered
          ? " TargetScan always scans its full dataset, so it does not shrink with the filter."
          : ""}
      </p>

      {isLong && suggestTargets ? (
        <Alert
          color="primary"
          variant="flat"
          title={`${total.charAt(0).toUpperCase()}${total.slice(1)} genome-wide`}
          description="If you already know which genes you care about, list them under Select Target below and this job will finish in about a minute. Leave it blank to get the full genome-wide target table."
        />
      ) : null}

      {withoutRnahybrid !== null ? (
        <p className="text-xs text-zinc-600">
          RNAhybrid accounts for most of it: without RNAhybrid this job would take{" "}
          <strong>{formatRoughDuration(withoutRnahybrid)}</strong>.
        </p>
      ) : null}
    </div>
  );
}
