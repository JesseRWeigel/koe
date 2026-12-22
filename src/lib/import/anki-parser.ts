import type { NewVocabularyItem } from "@/lib/vocabulary/store";
import type { LanguageCode } from "@/lib/languages";

export interface ImportedCard {
  fields: string[];
}

export interface ImportMapping {
  wordField: number;
  readingField: number | null;
  meaningField: number;
}

function detectDelimiter(text: string): string {
  const firstLine = text.split("\n")[0] ?? "";
  if (firstLine.includes("\t")) return "\t";
  return ",";
}

function parseLine(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;
  let i = 0;

  while (i < line.length) {
    const char = line[i];

    if (inQuotes) {
      if (char === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          // Escaped quote
          current += '"';
          i += 2;
          continue;
        }
        // End of quoted field
        inQuotes = false;
        i++;
        continue;
      }
      current += char;
      i++;
    } else {
      if (char === '"' && current.length === 0) {
        inQuotes = true;
        i++;
        continue;
      }
      if (char === delimiter) {
        fields.push(current.trim());
        current = "";
        i++;
        continue;
      }
      current += char;
      i++;
    }
  }

  fields.push(current.trim());
  return fields;
}

export function parseAnkiExport(
  text: string,
  delimiter?: string
): ImportedCard[] {
  if (!text.trim()) return [];

  const lines = text.replace(/^\uFEFF/, "").split("\n");
  const namedSeparators = new Map([
    ["tab", "\t"], ["comma", ","], ["semicolon", ";"],
    ["space", " "], ["pipe", "|"], ["colon", ":"],
  ]);
  const metadata = new Set([
    "separator", "html", "tags", "columns", "notetype", "deck",
    "notetype column", "deck column", "tags column", "guid column",
  ]);
  // Anki exports can begin with #key:value headers. Only consume recognized
  // headers before the first data row; hash-prefixed cards remain valid data.
  let firstData = 0;
  let headerDelimiter: string | undefined;
  while (firstData < lines.length) {
    const line = lines[firstData];
    if (!line.trim()) {
      firstData++;
      continue;
    }
    const header = /^#([^:]+):(.*)$/.exec(line.replace(/\r$/, ""));
    const key = header?.[1].toLowerCase();
    if (!key || !metadata.has(key)) break;
    if (key === "separator") {
      const value = header![2];
      const named = namedSeparators.get(value.trim().toLowerCase());
      headerDelimiter = named ?? (value.length === 1 ? value : undefined);
    }
    firstData++;
  }

  const effectiveDelimiter = delimiter ?? headerDelimiter ?? detectDelimiter(lines[firstData] ?? "");
  const cards: ImportedCard[] = [];

  for (const line of lines.slice(firstData)) {
    if (!line.trim()) continue;
    const fields = parseLine(line, effectiveDelimiter);
    cards.push({ fields });
  }

  return cards;
}

export function mapToVocabulary(
  cards: ImportedCard[],
  mapping: ImportMapping,
  languageCode: string
): NewVocabularyItem[] {
  const items: NewVocabularyItem[] = [];

  for (const card of cards) {
    const word = card.fields[mapping.wordField]?.trim() ?? "";
    const meaning = card.fields[mapping.meaningField]?.trim() ?? "";

    if (!word || !meaning) continue;

    const reading =
      mapping.readingField !== null
        ? (card.fields[mapping.readingField]?.trim() ?? null)
        : null;

    items.push({
      word,
      reading: reading || null,
      meaning,
      partOfSpeech: "noun",
      languageCode: languageCode as LanguageCode,
      contextSentences: [],
      tags: ["imported"],
    });
  }

  return items;
}
