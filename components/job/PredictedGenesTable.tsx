"use client";

import type { ReactNode } from "react";

import { useEffect, useRef, useState } from "react";
import { Button, Input, Spinner } from "@heroui/react";

import { EnsemblIdCell, GeneLabelCell, hasEnsemblIds } from "@/components/job/TargetIds";
import { getJobResults } from "@/lib/api";
import type { JobResultsResponse, SequenceInfo, VennData } from "@/lib/types";

const PAGE_SIZE = 20;

type SortBy = "gene_label" | "tool_count";
type SortOrder = "asc" | "desc";

interface Props {
  jobId: string;
  /** Record ids to show; `null` for the backend default (the wild-type records). */
  sequences?: string[] | null;
  onVennData?: (venn: VennData) => void;
  /** Reports the job's records (once per load) so the parent can offer a selector. */
  onSequences?: (sequences: SequenceInfo[]) => void;
  /** Shown at the right end of the filter row (e.g. "Compare with WT"). */
  action?: ReactNode;
}

function SortIcon({ active, order }: { active: boolean; order: SortOrder }) {
  if (!active) return <span className="text-zinc-300">↕</span>;
  return <span className="text-teal-600">{order === "asc" ? "↑" : "↓"}</span>;
}

export function PredictedGenesTable({
  jobId,
  sequences = null,
  onVennData,
  onSequences,
  action,
}: Props) {
  const [filterInput, setFilterInput] = useState("");
  const [keyword, setKeyword] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("tool_count");
  const [order, setOrder] = useState<SortOrder>("desc");
  const [offset, setOffset] = useState(0);

  const [data, setData] = useState<JobResultsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The Venn/UpSet plots describe the selected records, so they are reported
  // once per selection (not per page or keyword, whose venn is filtered).
  const selectionKey = sequences ? sequences.join("\n") : "";
  const vennReportedForRef = useRef<string | null>(null);
  const sequencesReportedRef = useRef(false);

  function handleFilterChange(value: string) {
    setFilterInput(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setKeyword(value);
      setOffset(0);
    }, 300);
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    getJobResults(jobId, {
      keyword: keyword || undefined,
      sortBy,
      ascendOrDescend: order,
      offset,
      number: PAGE_SIZE,
      sequences: sequences ?? undefined,
    })
      .then((result) => {
        if (!active) return;
        setData(result);
        if (!keyword && result.venn && onVennData && vennReportedForRef.current !== selectionKey) {
          vennReportedForRef.current = selectionKey;
          onVennData(result.venn);
        }
        if (!sequencesReportedRef.current && result.sequences && onSequences) {
          sequencesReportedRef.current = true;
          onSequences(result.sequences);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load results.");
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [jobId, keyword, sortBy, order, offset, sequences, selectionKey, onVennData, onSequences]);

  function toggleSort(column: SortBy) {
    if (sortBy === column) {
      setOrder((o) => (o === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(column);
      setOrder(column === "tool_count" ? "desc" : "asc");
    }
    setOffset(0);
  }

  const total = data?.total ?? 0;
  // Ensembl gene / transcript columns replace the raw target id (RefSeq for
  // miR-Target), which stays in the CSV download. Older backends send no
  // Ensembl ids, so keep their id column.
  const showEnsembl = hasEnsemblIds(data?.genes);
  const totalPages = Math.ceil(total / PAGE_SIZE);
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;

  return (
    <div className="space-y-4">
      {/* Filter row */}
      <div className="flex flex-wrap items-center gap-3">
        <Input
          placeholder="Filter by gene label, Ensembl ID, gene name or tool…"
          value={filterInput}
          onValueChange={handleFilterChange}
          size="sm"
          variant="bordered"
          className="w-full sm:w-96"
          classNames={{ inputWrapper: "bg-white" }}
          isClearable
          onClear={() => handleFilterChange("")}
        />
        {data ? (
          <p className="text-sm text-zinc-500">
            {keyword ? (
              <>
                <span className="font-medium text-zinc-700">{total.toLocaleString()}</span> match
                {total !== 1 ? "es" : ""} of{" "}
                <span className="font-medium text-zinc-700">
                  {data.total_genes.toLocaleString()}
                </span>{" "}
                total genes
              </>
            ) : (
              <>
                <span className="font-medium text-zinc-700">
                  {data.total_genes.toLocaleString()}
                </span>{" "}
                gene{data.total_genes !== 1 ? "s" : ""} total
              </>
            )}
          </p>
        ) : null}
        {action ? <div className="ml-auto">{action}</div> : null}
      </div>

      {error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
          {error}
        </p>
      ) : loading && !data ? (
        <div className="flex items-center gap-2 text-sm text-zinc-600">
          <Spinner size="sm" /> Loading results…
        </div>
      ) : (
        <>
          <div className="relative overflow-x-auto rounded-xl border border-zinc-200">
            {loading ? (
              <div className="absolute inset-0 flex items-center justify-center bg-white/60 backdrop-blur-[1px]">
                <Spinner size="sm" />
              </div>
            ) : null}

            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold uppercase tracking-wide text-zinc-600">
                  <th className="w-14 px-4 py-3 text-right">NO.</th>
                  <th className="px-4 py-3 text-left">
                    <button
                      type="button"
                      onClick={() => toggleSort("gene_label")}
                      className="flex items-center gap-1 hover:text-zinc-900"
                    >
                      GENE LABEL
                      <SortIcon active={sortBy === "gene_label"} order={order} />
                    </button>
                  </th>
                  {showEnsembl ? (
                    <>
                      <th className="px-4 py-3 text-left">ENSEMBL GENE</th>
                      <th className="px-4 py-3 text-left">ENSEMBL TRANSCRIPT</th>
                    </>
                  ) : null}
                  <th className="px-4 py-3 text-left">
                    <button
                      type="button"
                      onClick={() => toggleSort("tool_count")}
                      className="flex items-center gap-1 hover:text-zinc-900"
                    >
                      TOOLS
                      <SortIcon active={sortBy === "tool_count"} order={order} />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left">GENE NAME</th>
                  {showEnsembl ? null : <th className="px-4 py-3 text-left">GENE ID</th>}
                </tr>
              </thead>
              <tbody>
                {!data?.genes.length ? (
                  <tr>
                    <td colSpan={5 + (showEnsembl ? 1 : 0)} className="px-4 py-8 text-center text-zinc-500">
                      No genes match the current filter.
                    </td>
                  </tr>
                ) : (
                  data.genes.map((gene, idx) => (
                    <tr key={gene.gene_id} className="border-b border-zinc-100 hover:bg-zinc-50/70">
                      <td className="px-4 py-2.5 text-right text-xs text-zinc-400">
                        {offset + idx + 1}
                      </td>
                      <GeneLabelCell value={gene.gene_label} />
                      {showEnsembl ? (
                        <>
                          <EnsemblIdCell value={gene.ensembl_gene} />
                          <EnsemblIdCell value={gene.ensembl_transcript} />
                        </>
                      ) : null}
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 text-xs text-zinc-400">({gene.tool_count})</span>
                          {gene.tools.map((tool) => (
                            <span
                              key={tool}
                              className="inline-block rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-700"
                            >
                              {tool}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-zinc-700">{gene.gene_name}</td>
                      {showEnsembl ? null : (
                        <td className="px-4 py-2.5 font-mono text-xs text-zinc-500">{gene.gene_id}</td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-600">
              <p>
                Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of{" "}
                {total.toLocaleString()}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="flat"
                  isDisabled={offset === 0}
                  onPress={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                >
                  Previous
                </Button>
                <span className="text-xs text-zinc-500">
                  Page {currentPage} of {totalPages}
                </span>
                <Button
                  size="sm"
                  variant="flat"
                  isDisabled={offset + PAGE_SIZE >= total}
                  onPress={() => setOffset(offset + PAGE_SIZE)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
