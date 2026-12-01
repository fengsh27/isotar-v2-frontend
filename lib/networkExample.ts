// The miR-Network wizard's example miRNA, the counterpart of the Pairs step's
// example pairs (lib/pairs.ts): loading both gives a job that is known to
// produce a populated network. hsa-miR-101-3p on hg38 with its canonical
// precursor hsa-mir-101-1 and one seed variant (6:U|A), the same inputs as
// the server's demo network job: all eight example pairs bridge for the wild
// type and the variant loses most of them and gains RAC1. hg19 has no
// matching pair set (three of the transcripts are absent there), so it has
// no miRNA example either.

import type { ModificationInput } from "@/lib/operation";

export interface ExampleVariant {
  shiftLeft: string;
  shiftRight: string;
  rows: ModificationInput[];
}

export interface ExampleMirna {
  mirnaId: string;
  /** Precursor to pin; both miR-101 precursors share the mature sequence. */
  preId: string;
  variants: ExampleVariant[];
  /** Short description for the note under the button. */
  summary: string;
}

const HG38_EXAMPLE_MIRNA: ExampleMirna = {
  mirnaId: "hsa-miR-101-3p",
  preId: "hsa-mir-101-1",
  variants: [{ shiftLeft: "", shiftRight: "", rows: [{ position: "6", original: "U", replacement: "A" }] }],
  summary:
    "hsa-miR-101-3p (precursor hsa-mir-101-1) with one seed variant, U→A at position 6. The example pairs on the next step were chosen to bridge it.",
};

const EXAMPLE_MIRNAS: Record<string, ExampleMirna> = {
  hg38: HG38_EXAMPLE_MIRNA,
};

/** The example for a genome, or null when none is offered. */
export function exampleMirna(genome: string | undefined): ExampleMirna | null {
  return genome ? EXAMPLE_MIRNAS[genome] ?? null : null;
}
