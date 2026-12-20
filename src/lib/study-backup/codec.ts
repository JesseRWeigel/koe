// This codec has no storage or network side effects. An import UI must explicitly
// obtain consent and apply the entire validated payload as a separate operation.
const format = "koe-study-backup";
const version = 1;
export const MAX_STUDY_BACKUP_BYTES = 5 * 1024 * 1024;
const keys = [
  "koe-vocabulary", "koe-srs-state", "koe-review-stats", "koe-streak",
  "koe-conversations-v2", "koe-conversation-count-v2", "koe-conversations",
] as const;

type StudyKey = (typeof keys)[number];
type StudyData = Partial<Record<StudyKey, unknown>>;

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const hasOnly = (value: object, fields: readonly string[]) =>
  Object.keys(value).every((key) => fields.includes(key));
const date = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value));
const count = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const strings = (value: unknown) => Array.isArray(value) && value.every((x) => typeof x === "string");
const vocabularyFields = ["id", "word", "reading", "meaning", "partOfSpeech", "languageCode", "contextSentences", "tags", "createdAt"];
const vocabulary = (value: unknown) => Array.isArray(value) && value.every((x) =>
  object(x) && hasOnly(x, vocabularyFields) &&
  [x.id, x.word, x.meaning, x.partOfSpeech, x.languageCode].every((s) => typeof s === "string") &&
  (x.reading === null || typeof x.reading === "string") &&
  strings(x.contextSentences) && strings(x.tags) && date(x.createdAt)
);
const history = (value: unknown) => Array.isArray(value) && value.every((x) =>
  object(x) && hasOnly(x, ["id", "language", "level", "startedAt", "messages"]) &&
  [x.id, x.language, x.level].every((s) => typeof s === "string") &&
  date(x.startedAt) && Array.isArray(x.messages) && x.messages.every((m) =>
    object(m) && hasOnly(m, ["role", "text"]) &&
    (m.role === "user" || m.role === "assistant") && typeof m.text === "string"
  )
);
const fsrsCounts = ["elapsed_days", "learning_steps", "scheduled_days", "reps", "lapses"];
const fsrs = (value: unknown) => object(value) && Object.entries(value).every(([id, c]) =>
  id !== "__proto__" && id !== "constructor" && id !== "prototype" && object(c) &&
  hasOnly(c, ["due", "stability", "difficulty", "state", "last_review", ...fsrsCounts]) &&
  date(c.due) && (c.last_review == null || date(c.last_review)) &&
  [c.stability, c.difficulty].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0) &&
  count(c.state) && c.state <= 3 &&
  fsrsCounts.every((key) => key === "learning_steps" && c[key] === undefined || count(c[key]))
);

const validators: Record<StudyKey, (value: unknown) => boolean> = {
  "koe-vocabulary": vocabulary,
  "koe-srs-state": fsrs,
  "koe-review-stats": (v) => object(v) && hasOnly(v, ["correct", "total"]) &&
    count(v.correct) && count(v.total) && v.correct <= v.total,
  "koe-streak": (v) => object(v) && hasOnly(v, ["currentStreak", "lastStudyDate"]) &&
    count(v.currentStreak) && (v.lastStudyDate === null ||
      typeof v.lastStudyDate === "string" && /^\d{4}-\d\d-\d\d$/.test(v.lastStudyDate) &&
      date(v.lastStudyDate) && new Date(v.lastStudyDate).toISOString().slice(0, 10) === v.lastStudyDate),
  "koe-conversations-v2": history,
  "koe-conversation-count-v2": count,
  "koe-conversations": (v) => history(v) || count(v),
};

export function parseStudyBackup(raw: string): StudyData {
  if (new TextEncoder().encode(raw).byteLength > MAX_STUDY_BACKUP_BYTES) throw new Error("Study backup is too large.");
  const value: unknown = JSON.parse(raw);
  if (!object(value) || !hasOnly(value, ["format", "version", "data"]) ||
    value.format !== format || value.version !== version ||
    !object(value.data) || !hasOnly(value.data, keys)) {
    throw new Error("Unsupported Koe study backup.");
  }
  for (const key of keys) {
    if (Object.hasOwn(value.data, key) && !validators[key](value.data[key])) {
      throw new Error(`Invalid study backup section: ${key}.`);
    }
  }
  return value.data;
}

// Current and migrated histories may carry extra fields the live reader tolerates.
// Export only the public schema; keep strict validation for the resulting file.
function exportHistory(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((entry) => {
    if (!object(entry)) return entry;
    const { id, language, level, startedAt, messages } = entry;
    return {
      id, language, level, startedAt,
      messages: Array.isArray(messages)
        ? messages.map((message) => object(message)
          ? { role: message.role, text: message.text }
          : message)
        : messages,
    };
  });
}

export function createStudyBackup(
  storage: Pick<Storage, "getItem">,
  { includeConversations = false } = {},
): string {
  const data: StudyData = {};
  for (const key of keys) {
    if (!includeConversations && (key === "koe-conversations-v2" || key === "koe-conversations")) continue;
    const raw = storage.getItem(key);
    if (raw !== null) {
      const value: unknown = JSON.parse(raw);
      data[key] = key === "koe-conversations-v2" || key === "koe-conversations"
        ? exportHistory(value)
        : value;
    }
  }
  if (Object.keys(data).length === 0) throw new Error("No saved study data to export yet.");
  const raw = JSON.stringify({ format, version, data }, null, 2);
  parseStudyBackup(raw);
  return raw;
}

// Return counts only, never private study text or an applicable storage payload.
export function previewStudyBackup(raw: string) {
  const data = parseStudyBackup(raw);
  const listCount = (value: unknown): number | null => Array.isArray(value) ? value.length : null;
  const conversationCounts = [
    listCount(data["koe-conversations-v2"]),
    listCount(data["koe-conversations"]),
  ];
  return {
    vocabulary: listCount(data["koe-vocabulary"]),
    reviewCards: object(data["koe-srs-state"]) ? Object.keys(data["koe-srs-state"]).length : null,
    primaryConversationRecords: conversationCounts[0],
    legacyConversationRecords: conversationCounts[1],
  };
}
