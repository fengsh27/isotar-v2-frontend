"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Alert, Button, Card, CardBody, Chip, Spinner } from "@heroui/react";

import { getDemoJobs, getJob, killJob } from "@/lib/api";
import { readTrackedJobIds, untrackJobId } from "@/lib/jobStorage";
import { STATUS_COLOR, WORKFLOW_SHORT_LABELS } from "@/lib/constants";
import type { JobRecord } from "@/lib/types";

type JobRow = {
  jobId: string;
  job?: JobRecord;
  error?: string;
  /** A registered demo job (GET /api/v1/jobs/demo): listed first for every
   *  visitor, never stored in this browser, and read-only and already
   *  finished, so it has no Query Status, Remove or Kill button. */
  demo?: boolean;
};

function formatDateTime(value?: number): string {
  if (value === undefined || value === null) return "-";
  return new Date(value * 1000).toLocaleString();
}

function jobStatus(row: JobRow): JobRecord["status"] | "unknown" {
  return row.job?.status ?? "unknown";
}

async function fetchJobs(ids: string[], demoIds: Set<string>): Promise<JobRow[]> {
  const rows = await Promise.all(
    ids.map(async (jobId): Promise<JobRow> => {
      const demo = demoIds.has(jobId);
      try {
        const job = await getJob(jobId);
        return { jobId, job, demo: demo || job.demo === true };
      } catch (error) {
        return {
          jobId,
          demo,
          error: error instanceof Error ? error.message : "Unable to fetch job from server.",
        };
      }
    }),
  );

  return rows;
}

/** The server's demo job ids, in its workflow order; none when the server has
 *  no demos or the listing fails, so the browser's own jobs still load. */
async function fetchDemoJobIds(): Promise<string[]> {
  try {
    return (await getDemoJobs()).map((job) => job.job_id);
  } catch {
    return [];
  }
}

export default function JobsPage() {
  const [rows, setRows] = useState<JobRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyJobIds, setBusyJobIds] = useState<string[]>([]);

  const demoCount = useMemo(() => rows.filter((row) => row.demo).length, [rows]);
  const trackedCount = rows.length - demoCount;

  const runningCount = useMemo(
    () =>
      rows.filter(
        (row) => !row.demo && (row.job?.status === "queued" || row.job?.status === "running"),
      ).length,
    [rows],
  );

  function markBusy(jobId: string, busy: boolean) {
    setBusyJobIds((prev) => {
      if (busy) {
        return prev.includes(jobId) ? prev : [...prev, jobId];
      }

      return prev.filter((item) => item !== jobId);
    });
  }

  async function loadTrackedJobs() {
    setIsLoading(true);
    setError("");

    try {
      // Demo jobs first; a demo id this browser also tracks is listed once, as
      // a demo.
      const demoIds = await fetchDemoJobIds();
      const demoSet = new Set(demoIds);
      const ids = [...demoIds, ...readTrackedJobIds().filter((id) => !demoSet.has(id))];

      if (!ids.length) {
        setRows([]);
        return;
      }

      setRows(await fetchJobs(ids, demoSet));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load tracked jobs.");
      setRows([]);
    } finally {
      setIsLoading(false);
    }
  }

  async function refreshJob(jobId: string) {
    markBusy(jobId, true);
    setError("");

    try {
      const job = await getJob(jobId);
      setRows((prev) => prev.map((row) => (row.jobId === jobId ? { ...row, job, error: undefined } : row)));
    } catch (refreshError) {
      const message =
        refreshError instanceof Error ? refreshError.message : "Unable to query this job status.";
      setRows((prev) =>
        prev.map((row) => (row.jobId === jobId ? { ...row, job: undefined, error: message } : row)),
      );
    } finally {
      markBusy(jobId, false);
    }
  }

  async function cancelJob(jobId: string) {
    markBusy(jobId, true);
    setError("");

    try {
      const killed = await killJob(jobId);
      setRows((prev) =>
        prev.map((row) =>
          row.jobId === jobId && row.job
            ? { ...row, job: { ...row.job, status: killed.status } }
            : row,
        ),
      );
    } catch (killError) {
      setError(killError instanceof Error ? killError.message : "Unable to kill this job.");
    } finally {
      markBusy(jobId, false);
    }
  }

  function removeJob(jobId: string) {
    untrackJobId(jobId);
    setRows((prev) => prev.filter((row) => row.jobId !== jobId));
  }

  useEffect(() => {
    loadTrackedJobs();
  }, []);

  return (
    <div className="space-y-4 fade-rise">
      <header className="surface-panel-strong flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
        <div>
          <h1 className="text-3xl font-semibold text-zinc-900">My Jobs</h1>
          <p className="mt-1 text-sm text-zinc-700">
            Tracked jobs in this browser: {trackedCount}
            {runningCount ? ` (${runningCount} active)` : ""}
            {demoCount ? `, plus ${demoCount} demo job${demoCount === 1 ? "" : "s"}` : ""}
          </p>
        </div>
        <Button variant="flat" onPress={loadTrackedJobs}>
          Refresh All
        </Button>
      </header>

      {error ? (
        <Alert color="danger" title={error} description="Check API connectivity and retry." />
      ) : null}

      {isLoading ? (
        <div className="flex items-center gap-2 text-sm text-zinc-600">
          <Spinner size="sm" /> Loading tracked jobs...
        </div>
      ) : null}

      {!isLoading && !trackedCount ? (
        <Card className="surface-panel rounded-2xl border-0">
          <CardBody className="text-sm text-zinc-700">
            No tracked jobs in local storage. Start one from{" "}
            <Link className="text-teal-700 underline" href="/run">
              Run Analysis
            </Link>
            .
          </CardBody>
        </Card>
      ) : null}

      <div className="space-y-3">
        {rows.map((row) => {
          const status = jobStatus(row);
          const isBusy = busyJobIds.includes(row.jobId);
          const canKill =
            !row.demo && (row.job?.status === "queued" || row.job?.status === "running");

          return (
            <Card key={row.jobId} className="surface-panel rounded-2xl border-0">
              <CardBody className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-zinc-900">{row.jobId}</p>
                      {row.demo ? (
                        <Chip size="sm" variant="flat" color="warning">
                          Demo
                        </Chip>
                      ) : null}
                      {row.job?.workflow ? (
                        <Chip size="sm" variant="flat" color="secondary">
                          {WORKFLOW_SHORT_LABELS[row.job.workflow]}
                        </Chip>
                      ) : null}
                    </div>
                    <p className="text-xs text-zinc-600">
                      Created {formatDateTime(row.job?.created_at)}
                      {row.demo ? " · Read-only example shared by every visitor" : ""}
                    </p>
                  </div>
                  <Chip
                    color={status === "unknown" ? "default" : STATUS_COLOR[status]}
                    variant="flat"
                    className="capitalize"
                  >
                    {status}
                  </Chip>
                </div>

                {row.error ? (
                  <Alert
                    color="warning"
                    title="Unable to fetch this job from server."
                    description={row.error}
                    variant="flat"
                  />
                ) : null}

                <div className="flex flex-wrap items-center gap-2">
                  {row.demo ? null : (
                    <Button size="sm" variant="flat" onPress={() => refreshJob(row.jobId)} isLoading={isBusy}>
                      Query Status
                    </Button>
                  )}
                  <Link href={`/jobs/${row.jobId}`}>
                    <Button as="span" size="sm" color="primary" variant="flat">
                      View
                    </Button>
                  </Link>
                  {row.job?.status === "succeeded" ? (
                    <Link href={`/jobs/${row.jobId}`}>
                      <Button as="span" size="sm" variant="flat">
                        Obtain Result
                      </Button>
                    </Link>
                  ) : null}
                  {canKill ? (
                    <Button
                      size="sm"
                      variant="flat"
                      color="danger"
                      onPress={() => cancelJob(row.jobId)}
                      isLoading={isBusy}
                    >
                      Kill Job
                    </Button>
                  ) : null}
                  {row.demo ? null : (
                    <Button size="sm" variant="flat" onPress={() => removeJob(row.jobId)}>
                      Remove
                    </Button>
                  )}
                </div>
              </CardBody>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
