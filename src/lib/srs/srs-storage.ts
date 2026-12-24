import { createNewCard } from "./engine";
import type { Card } from "ts-fsrs";
import type { VocabularyItem } from "@/lib/vocabulary/store";

export const SRS_STORAGE_KEY = "koe-srs-state";

export type SrsStateMap = Record<string, Card>;

/**
 * Load all SRS card states from localStorage.
 */
function readSrsState(): SrsStateMap | undefined {
  try {
    const raw = localStorage.getItem(SRS_STORAGE_KEY);
    if (raw === null) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    // Rehydrate Date fields
    const entries: Array<[string, Card]> = [];
    for (const [id, card] of Object.entries(parsed)) {
      if (!card || typeof card !== "object" || Array.isArray(card)) return undefined;
      const c = card as Card & { due: string; last_review: string | null };
      if (typeof c.due !== "string" || !Number.isFinite(Date.parse(c.due))) return undefined;
      if (c.last_review != null && (typeof c.last_review !== "string" || !Number.isFinite(Date.parse(c.last_review)))) return undefined;
      entries.push([id, {
        ...c,
        due: new Date(c.due),
        last_review: c.last_review ? new Date(c.last_review) : null,
      } as Card]);
    }
    return Object.fromEntries(entries);
  } catch {
    return undefined;
  }
}

/** Read-only callers retain their empty-state fallback. Writes must not. */
export function loadSrsState(): SrsStateMap {
  return readSrsState() ?? {};
}

/**
 * Save all SRS card states to localStorage.
 */
export function saveSrsState(state: SrsStateMap): boolean {
  try {
    localStorage.setItem(SRS_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/**
 * Get the SRS card state for a specific vocabulary item.
 * Returns a new card if no state exists.
 */
export function getSrsCardState(vocabId: string): Card {
  const state = loadSrsState();
  return state[vocabId] ?? createNewCard();
}

/**
 * Update and persist the SRS card state for a specific vocabulary item.
 */
export function updateSrsCardState(vocabId: string, card: Card): boolean {
  const state = readSrsState();
  // An unavailable or malformed store must not be replaced by one rating.
  if (!state) return false;
  return saveSrsState({ ...state, [vocabId]: card });
}

/**
 * Compare the stored schedule to the one shown in the review session before
 * writing. This protects sequential saves from another tab, not atomic CAS.
 */
export function saveReviewRating(
  vocabId: string,
  expected: Card | undefined,
  card: Card
): "saved" | "changed" | "unavailable" {
  const state = readSrsState();
  if (!state) return "unavailable";
  if (JSON.stringify(state[vocabId]) !== JSON.stringify(expected)) return "changed";
  return saveSrsState({ ...state, [vocabId]: card }) ? "saved" : "unavailable";
}

/**
 * Get vocabulary items that are due for review.
 * Items with no SRS state are considered new and always due.
 */
export function getDueVocabCards(items: VocabularyItem[], state = loadSrsState()): VocabularyItem[] {
  const now = new Date();

  return items.filter((item) => {
    const card = state[item.id];
    if (!card) return true; // New card, always due
    const due = new Date(card.due);
    return due.getTime() <= now.getTime();
  });
}
