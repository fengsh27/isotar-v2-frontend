import type {
  CompareParams,
  CompareResponse,
  CreateJobPayload,
  CreateJobResponse,
  CreateNetworkJobPayload,
  EnrichmentResult,
  EnrichmentRunRequest,
  EnrichmentRunResponse,
  DemoJob,
  DemoJobsResponse,
  RuntimeEstimate,
  RuntimeEstimatePayload,
  JobRecord,
  JobResultsParams,
  JobResultsResponse,
  KillJobResponse,
  MirnaValidationResponse,
  NetworkResponse,
  TargetValidationResponse,
  VerificationConfig,
  VerificationParams,
  VerificationStartResponse,
  VerificationStatus,
} from "@/lib/types";

// When empty the browser sends relative requests (e.g. /api/v1/jobs), which are
// transparently proxied to Flask by the Next.js rewrites in next.config.ts.
// Set NEXT_PUBLIC_API_BASE only if you need to bypass the proxy (e.g. a separate
// production deployment where the API lives on a different origin).
const API_BASE =  process.env.NEXT_PUBLIC_API_BASE?.replace(/\/$/, "") ?? "";

class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function toUrl(path: string): string {
  return `${API_BASE}${path}`;
}

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(toUrl(path), {
    ...init,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const raw = await response.text();
  let data: unknown = null;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      // Not JSON: a proxy, gateway or firewall answered with its own page
      // (e.g. an HTML 504 after a timeout). Report that instead of the
      // parser's "Unrecognized token '<'".
      throw new ApiError(nonJsonMessage(response, raw, path), response.status);
    }
  }

  if (!response.ok) {
    throw new ApiError(errorMessage(data, response), response.status);
  }

  return data as T;
}

function statusLine(response: Response): string {
  return response.statusText
    ? `HTTP ${response.status} ${response.statusText}`
    : `HTTP ${response.status}`;
}

/** The backend reports failures as `{error, hint?}` (a few older endpoints as
 *  `{message}`); fold them into one readable line. */
function errorMessage(data: unknown, response: Response): string {
  if (typeof data === "object" && data !== null) {
    const rec = data as { error?: unknown; message?: unknown; hint?: unknown };
    const main =
      typeof rec.error === "string"
        ? rec.error
        : typeof rec.message === "string"
          ? rec.message
          : null;
    if (main) {
      return typeof rec.hint === "string" ? `${main} (${rec.hint})` : main;
    }
  }
  return `Request failed (${statusLine(response)})`;
}

/** Describe a response whose body is not JSON — almost always an HTML page
 *  from something between the browser and isoTar 2 (gateway timeout, firewall
 *  block, login page). Names the status, the page's own title and the request,
 *  so the failure can be reported and traced. */
function nonJsonMessage(response: Response, raw: string, path: string): string {
  const title = raw.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1];
  const text = (title ?? raw.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  const request = path.split("?")[0];
  const what = response.ok
    ? `expected data from ${request} but received a web page instead (${statusLine(response)})`
    : `${request} failed with ${statusLine(response)}; the server returned a web page instead of an error message`;
  return `${what}${text ? `: "${text}"` : ""}. This usually comes from the network proxy in front of isoTar 2; please try again, and report the time and job ID if it persists.`;
}

export async function validateMiRNA(
  id: string,
): Promise<MirnaValidationResponse> {
  const trimmed = id.trim();

  if (!trimmed) {
    return {
      valid: false,
      message: "miRNA ID is required before validation.",
    };
  }

  return fetchJson<MirnaValidationResponse>(
    `/mirna/validate?id=${encodeURIComponent(trimmed)}`,
  );
}

export async function validateTargets(
  targets: string[],
  genome: string,
  targetType: "gene" | "lncrna",
): Promise<TargetValidationResponse> {
  return fetchJson<TargetValidationResponse>("/api/v1/targets/validate", {
    method: "POST",
    body: JSON.stringify({ targets, genome, target_type: targetType }),
  });
}

export async function createJob(
  payload: CreateJobPayload,
): Promise<CreateJobResponse> {
  return fetchJson<CreateJobResponse>("/api/v1/jobs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function createNetworkJob(
  payload: CreateNetworkJobPayload,
): Promise<CreateJobResponse> {
  return fetchJson<CreateJobResponse>("/api/v1/jobs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getJob(jobId: string): Promise<JobRecord> {
  return fetchJson<JobRecord>(`/api/v1/jobs/${encodeURIComponent(jobId)}`);
}

/** The server's registered demo jobs, one per workflow; `[]` when none. */
export async function getDemoJobs(): Promise<DemoJob[]> {
  const body = await fetchJson<DemoJobsResponse>("/api/v1/jobs/demo");
  return body.demo_jobs ?? [];
}

/** Rough compute time for a job described like a submission (backend >= 0.3.41;
 *  older backends answer 404, which callers treat as "no estimate"). */
export async function estimateRuntime(payload: RuntimeEstimatePayload): Promise<RuntimeEstimate> {
  return fetchJson<RuntimeEstimate>("/api/v1/jobs/estimate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getNetwork(
  jobId: string,
  params: { topGenes?: number; topLncrna?: number } = {},
): Promise<NetworkResponse> {
  const query = new URLSearchParams();
  if (params.topGenes !== undefined) query.set("topGenes", String(params.topGenes));
  if (params.topLncrna !== undefined) query.set("topLncrna", String(params.topLncrna));
  const qs = query.toString() ? `?${query.toString()}` : "";
  return fetchJson<NetworkResponse>(
    `/api/v1/jobs/${encodeURIComponent(jobId)}/network${qs}`,
  );
}

export async function killJob(jobId: string): Promise<KillJobResponse> {
  return fetchJson<KillJobResponse>(
    `/api/v1/jobs/${encodeURIComponent(jobId)}/kill`,
    { method: "POST" },
  );
}

export async function getJobResults(
  jobId: string,
  params: JobResultsParams = {},
): Promise<JobResultsResponse> {
  const query = new URLSearchParams();
  if (params.keyword) query.set("keyword", params.keyword);
  if (params.sortBy) query.set("sortBy", params.sortBy);
  if (params.ascendOrDescend) query.set("ascendOrDescend", params.ascendOrDescend);
  if (params.offset !== undefined) query.set("offset", String(params.offset));
  if (params.number !== undefined) query.set("number", String(params.number));
  for (const sequence of params.sequences ?? []) query.append("sequence", sequence);

  const qs = query.toString() ? `?${query.toString()}` : "";
  return fetchJson<JobResultsResponse>(
    `/api/v1/jobs/${encodeURIComponent(jobId)}/result${qs}`,
  );
}

/** Classify every target of one variant against its wild type (shared /
 *  gained / lost / changed). Both ids come from a result's `sequences`. */
export async function getJobCompare(
  jobId: string,
  params: CompareParams,
): Promise<CompareResponse> {
  const query = new URLSearchParams();
  query.set("view", "compare");
  query.set("wt", params.wt);
  query.set("variant", params.variant);
  if (params.status) query.set("status", params.status);
  if (params.keyword) query.set("keyword", params.keyword);
  if (params.sortBy) query.set("sortBy", params.sortBy);
  if (params.ascendOrDescend) query.set("ascendOrDescend", params.ascendOrDescend);
  if (params.offset !== undefined) query.set("offset", String(params.offset));
  if (params.number !== undefined) query.set("number", String(params.number));
  return fetchJson<CompareResponse>(
    `/api/v1/jobs/${encodeURIComponent(jobId)}/result?${query.toString()}`,
  );
}

export async function getJobResult(jobId: string): Promise<Blob> {
  const path = `/api/v1/jobs/${encodeURIComponent(jobId)}/result`;
  const response = await fetch(toUrl(path), { cache: "no-store" });

  if (!response.ok) {
    const text = await response.text();
    let message: string;
    try {
      message = errorMessage(JSON.parse(text) as unknown, response);
    } catch {
      message = nonJsonMessage(response, text, path);
    }
    throw new ApiError(message, response.status);
  }

  return response.blob();
}

export async function runEnrichment(
  jobId: string,
  payload: EnrichmentRunRequest,
): Promise<EnrichmentRunResponse> {
  return fetchJson<EnrichmentRunResponse>(
    `/api/v1/jobs/${encodeURIComponent(jobId)}/enrichment`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export async function getEnrichment(jobId: string): Promise<EnrichmentResult> {
  return fetchJson<EnrichmentResult>(
    `/api/v1/jobs/${encodeURIComponent(jobId)}/enrichment`,
  );
}

export function getEnrichmentDotplotUrl(jobId: string): string {
  // Always same-origin: this URL is rendered in an <img src>, and browsers
  // block insecure image loads on HTTPS pages. The Next.js rewrites in
  // next.config.ts proxy this to the backend server-side, so we deliberately
  // skip NEXT_PUBLIC_API_BASE here.
  return `/api/v1/jobs/${encodeURIComponent(jobId)}/enrichment/dotplot`;
}

export async function getVerificationConfig(): Promise<VerificationConfig> {
  return fetchJson<VerificationConfig>("/api/v1/verification/config");
}

export async function runVerification(
  jobId: string,
  params: VerificationParams,
): Promise<VerificationStartResponse> {
  return fetchJson<VerificationStartResponse>(
    `/api/v1/jobs/${encodeURIComponent(jobId)}/verification`,
    { method: "POST", body: JSON.stringify(params) },
  );
}

/** Progress record plus, once succeeded, the full result. Throws an ApiError
 *  with status 404 while no verification has been started for the job. */
export async function getVerification(jobId: string): Promise<VerificationStatus> {
  return fetchJson<VerificationStatus>(
    `/api/v1/jobs/${encodeURIComponent(jobId)}/verification`,
  );
}

export function getVerificationDownloadUrl(jobId: string): string {
  // Same-origin for the same reason as the result zip: a download on an HTTPS
  // page from an HTTP backend is blocked as mixed content.
  return `/api/v1/jobs/${encodeURIComponent(jobId)}/verification/download`;
}

export { ApiError };
