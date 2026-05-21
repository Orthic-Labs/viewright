import type { Heading, List, ListItem } from "mdast";
import type { Detector, DetectorHit } from "./types";
import { nodeText } from "./nodeText";

export interface StepperData {
  title: string | null;
  steps: string[];
}

// Process-keyword vocabulary. Presence in the preceding heading is the main signal.
const PROCESS_WORDS = /\b(steps?|how\s*to|guide|recipe|instructions?|setup|set\s*up|process|walkthrough|tutorial|procedure|getting\s+started)\b/i;

/**
 * Stepper: an ordered list, optionally introduced by a process-keyword heading.
 * - heading + ordered list with a process word → high confidence
 * - bare ordered list                          → low confidence (gate falls back to plain)
 * - explicit hint                              → forced
 */
export const stepperDetector: Detector = (nodes, index, hint): DetectorHit | null => {
  let listIndex = index;
  let heading: Heading | null = null;

  if (nodes[index]?.type === "heading" && nodes[index + 1]?.type === "list") {
    heading = nodes[index] as Heading;
    listIndex = index + 1;
  } else if (nodes[index]?.type !== "list") {
    return null;
  }

  const list = nodes[listIndex] as List;
  if (list.type !== "list" || !list.ordered) return null;

  const steps = list.children
    .filter((c): c is ListItem => c.type === "listItem")
    .map((li) => nodeText(li).trim())
    .filter(Boolean);
  if (steps.length < 2) return null;

  const title = heading ? nodeText(heading).trim() : null;
  const consumed = heading ? 2 : 1;

  if (hint === "stepper") {
    return { kind: "stepper", confidence: 1, consumed, data: { title, steps } satisfies StepperData, forced: true };
  }

  let confidence = 0.3; // bare ordered list — below threshold, renders as plain
  if (title && PROCESS_WORDS.test(title)) confidence = 0.85;
  else if (title) confidence = 0.45;

  return { kind: "stepper", confidence, consumed, data: { title, steps } satisfies StepperData };
};
