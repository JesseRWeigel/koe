import { foldKana } from "@/lib/languages/fold-kana";
import type { LanguageCode } from "@/lib/languages";

export interface VocabularyItem {
  id: string;
  word: string;
  reading: string | null;
  meaning: string;
  partOfSpeech: string;
  languageCode: LanguageCode;
  contextSentences: string[];
  tags: string[];
  createdAt: Date;
}

export type NewVocabularyItem = Omit<VocabularyItem, "id" | "createdAt">;

const STORAGE_KEY = "koe-vocabulary";

interface StoredVocabularyItem {
  id: string;
  word: string;
  reading: string | null;
  meaning: string;
  partOfSpeech: string;
  languageCode: string;
  contextSentences: string[];
  tags: string[];
  createdAt: string;
}

function readStoredWords(): VocabularyItem[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) return [];
  const stored = JSON.parse(raw) as StoredVocabularyItem[];
  return stored.map((s) => ({
    ...s,
    languageCode: s.languageCode as LanguageCode,
    createdAt: new Date(s.createdAt),
  }));
}

function loadFromStorage(): VocabularyItem[] {
  try {
    return readStoredWords();
  } catch {
    return [];
  }
}

function saveToStorage(items: VocabularyItem[]): boolean {
  try {
    const toStore: StoredVocabularyItem[] = items.map((item) => ({
      ...item,
      createdAt: item.createdAt.toISOString(),
    }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toStore));
    return true;
  } catch {
    // localStorage may be unavailable (SSR, quota exceeded, etc.)
    return false;
  }
}

let words: VocabularyItem[] = loadFromStorage();

let nextId = 1;

function generateId(): string {
  return `vocab-${nextId++}-${Date.now().toString(36)}`;
}

export function resetStore(): void {
  words = loadFromStorage();
  nextId = 1;
}

export function subscribeToVocabularyChanges(onChange: () => void): () => void {
  const refresh = () => {
    resetStore();
    onChange();
  };
  const handleStorage = (event: StorageEvent) => {
    if (event.storageArea === window.localStorage &&
        (event.key === STORAGE_KEY || event.key === null)) {
      refresh();
    }
  };
  window.addEventListener("storage", handleStorage);
  // Another tab may have written while the vocabulary screen was unmounted.
  refresh();
  return () => window.removeEventListener("storage", handleStorage);
}

export function addVocabularyItems(
  items: readonly NewVocabularyItem[],
  seedOnlyIfEmpty?: LanguageCode
): VocabularyItem[] | null {
  // Import all rows together, based on the latest saved list rather than a tab's cache.
  let current: VocabularyItem[];
  try {
    current = readStoredWords();
    if (current.some((item) =>
      typeof item.id !== "string" || typeof item.word !== "string" ||
      !Array.isArray(item.contextSentences) || Number.isNaN(item.createdAt.getTime())
    )) return null;
  } catch {
    return null;
  }
  if (seedOnlyIfEmpty && current.some((item) => item.languageCode === seedOnlyIfEmpty)) {
    words = current;
    return [];
  }

  const ids = new Set(current.map((item) => item.id));
  const added = items.map((item) => {
    let id = generateId();
    while (ids.has(id)) id = generateId();
    ids.add(id);
    return { ...item, id, createdAt: new Date() };
  });
  const next = [...current, ...added];
  if (added.length && !saveToStorage(next)) return null;
  words = next;
  return added;
}

export function addWord(item: NewVocabularyItem): VocabularyItem {
  const added = addVocabularyItems([item]);
  if (!added) throw new Error("Could not save vocabulary word");
  return added[0];
}

export function saveReaderWord(
  word: string,
  meaning: string,
  sentence: string,
  languageCode: "ja" | "es",
  reading?: string
): "saved" | "already-saved" | "invalid" | "unavailable" {
  word = word.trim();
  meaning = meaning.trim();
  sentence = sentence.trim();
  const newReading = languageCode === "ja" ? reading?.trim() || null : null;
  if (!word || !meaning || !sentence) return "invalid";

  const key = (text: string) => text.trim().normalize("NFC").toLocaleLowerCase(languageCode);
  // Read the current durable list rather than overwriting another tab's
  // earlier save or treating unreadable storage as an empty vocabulary.
  let current: VocabularyItem[];
  try {
    current = readStoredWords();
    if (current.some((item) =>
      typeof item.id !== "string" || typeof item.word !== "string" ||
      !Array.isArray(item.contextSentences) || Number.isNaN(item.createdAt.getTime())
    )) return "unavailable";
  } catch {
    return "unavailable";
  }
  const index = current.findIndex(
    (item) => item.languageCode === languageCode && key(item.word) === key(word)
  );
  const existing = current[index];
  const hasSentence = existing?.contextSentences.includes(sentence);
  const fillReading = Boolean(existing && !existing.reading && newReading);
  if (hasSentence && !fillReading) {
    words = current;
    return "already-saved";
  }

  const next = [...current];
  if (existing) {
    next[index] = {
      ...existing,
      reading: fillReading ? newReading : existing.reading,
      contextSentences: hasSentence ? existing.contextSentences : [...existing.contextSentences, sentence],
    };
  } else {
    let id = generateId();
    while (current.some((item) => item.id === id)) id = generateId();
    next.push({
      id,
      createdAt: new Date(),
      word,
      reading: newReading,
      meaning,
      partOfSpeech: "expression",
      languageCode,
      contextSentences: [sentence],
      tags: [],
    });
  }
  if (!saveToStorage(next)) return "unavailable";
  words = next;
  return "saved";
}

export function getWords(languageCode?: string): VocabularyItem[] {
  if (!languageCode) return [...words];
  return words.filter((w) => w.languageCode === languageCode);
}

export function getWord(id: string): VocabularyItem | undefined {
  return words.find((w) => w.id === id);
}

// References opened outside Vocabulary must not depend on a tab's cached list.
export function getStoredWord(id: string): VocabularyItem | undefined {
  return loadFromStorage().find((w) => w.id === id);
}

export function updateWord(
  id: string,
  updates: Partial<Omit<VocabularyItem, "id" | "createdAt">>
): VocabularyItem | undefined {
  const index = words.findIndex((w) => w.id === id);
  if (index === -1) return undefined;
  words[index] = { ...words[index], ...updates };
  saveToStorage(words);
  return words[index];
}

type EditableWord = Pick<VocabularyItem, "word" | "reading" | "meaning">;

export function editJapaneseWord(
  id: string,
  expected: EditableWord,
  draft: EditableWord
): "saved" | "invalid" | "changed" | "unavailable" {
  const word = draft.word.trim();
  const reading = draft.reading?.trim() || null;
  const meaning = draft.meaning.trim();
  if (!word || !meaning) return "invalid";

  let current: VocabularyItem[];
  try {
    current = readStoredWords();
    if (current.some((item) =>
      typeof item.id !== "string" || typeof item.word !== "string" ||
      !Array.isArray(item.contextSentences) || Number.isNaN(item.createdAt.getTime())
    )) return "unavailable";
  } catch {
    return "unavailable";
  }

  const matches = current.filter((item) => item.id === id);
  if (matches.length !== 1 || matches[0].languageCode !== "ja") return "changed";
  const [existing] = matches;
  if (existing.word !== expected.word || existing.reading !== expected.reading ||
      existing.meaning !== expected.meaning) return "changed";

  // Retain the identity used by spaced repetition and any contexts saved in another tab.
  const next = current.map((item) =>
    item.id === id ? { ...item, word, reading, meaning } : item
  );
  if (!saveToStorage(next)) return "unavailable";
  words = next;
  return "saved";
}

export function deleteWord(id: string): boolean {
  // A reader save in another tab can leave this tab's cache stale.
  // Start from the durable list and only change the cache after a successful write.
  let current: VocabularyItem[];
  try {
    current = readStoredWords();
  } catch {
    return false;
  }
  const index = current.findIndex((w) => w.id === id);
  if (index === -1) return false;
  const next = current.filter((_, itemIndex) => itemIndex !== index);
  if (!saveToStorage(next)) return false;
  words = next;
  return true;
}

export function searchWords(
  query: string,
  languageCode?: string
): VocabularyItem[] {
  const lowerQuery = query.toLowerCase();
  const japaneseQuery = foldKana(query).toLowerCase();
  const filtered = languageCode
    ? words.filter((w) => w.languageCode === languageCode)
    : words;
  return filtered.filter((w) => {
    if (w.languageCode === "ja") {
      return [w.word, w.meaning, w.reading].some((field) =>
        field != null && foldKana(field).toLowerCase().includes(japaneseQuery)
      );
    }
    return (
      w.word.toLowerCase().includes(lowerQuery) ||
      w.meaning.toLowerCase().includes(lowerQuery) ||
      (w.reading && w.reading.toLowerCase().includes(lowerQuery))
    );
  });
}

