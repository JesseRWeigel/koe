import { describe, expect, it, vi } from "vitest";

import { createStudyBackup, parseStudyBackup, previewStudyBackup } from "./codec";

const time = "2026-12-19T08:00:00.000Z";
const basic = {
  "koe-vocabulary": [
    { id: "w1", word: "水", reading: "みず", meaning: "water", partOfSpeech: "noun", languageCode: "ja", contextSentences: [], tags: [], createdAt: time },
    { id: "w2", word: "agua", reading: null, meaning: "water", partOfSpeech: "noun", languageCode: "es", contextSentences: [], tags: [], createdAt: time },
  ],
  "koe-srs-state": { w1: { due: time, stability: 3, difficulty: 4, state: 2, elapsed_days: 1, learning_steps: 0, scheduled_days: 3, reps: 2, lapses: 0 } },
  "koe-review-stats": { correct: 1, total: 2 },
  "koe-streak": { lastStudyDate: "2026-12-19", currentStreak: 2 },
  "koe-conversation-count-v2": 4,
};
const conversations = {
  "koe-conversations-v2": [{ id: "c1", language: "ja", level: "N5", startedAt: time, messages: [{ role: "user", text: "synthetic" }] }],
  "koe-conversations": 2,
};

function storageWith(data: Record<string, unknown>) {
  return { getItem: vi.fn((key: string) => Object.hasOwn(data, key) ? JSON.stringify(data[key]) : null) };
}

describe("study data export", () => {
  it("preserves local study data and never reads transcripts or unrelated keys by default", () => {
    const storage = storageWith({ ...basic, ...conversations, "koe-provider-key": "synthetic" });
    expect(parseStudyBackup(createStudyBackup(storage))).toEqual(basic);
    expect(storage.getItem.mock.calls.flat()).toEqual(Object.keys(basic));
  });

  it("includes current and legacy conversation records only with opt-in", () => {
    const storage = storageWith({ ...basic, ...conversations });
    expect(parseStudyBackup(createStudyBackup(storage, { includeConversations: true }))).toEqual({ ...basic, ...conversations });
    const legacyHistory = { "koe-conversations": conversations["koe-conversations-v2"] };
    expect(parseStudyBackup(createStudyBackup(storageWith(legacyHistory), { includeConversations: true }))).toEqual(legacyHistory);
  });

  it("blocks blank or corrupt exports without silently losing data", () => {
    expect(() => createStudyBackup(storageWith({}))).toThrow(/No saved study data/);
    expect(() => createStudyBackup({ getItem: () => "{" })).toThrow();
    const broken = storageWith({ ...basic, "koe-review-stats": { correct: 3, total: 2 } });
    expect(() => createStudyBackup(broken)).toThrow(/koe-review-stats/);
  });

  it("rejects unsupported, malformed and oversized format payloads", () => {
    const pack = (data: Record<string, unknown>, version = 1) => JSON.stringify({ data, version, format: "koe-study-backup" });
    expect(() => parseStudyBackup(pack(basic, 2))).toThrow(/Unsupported/);
    expect(() => parseStudyBackup(pack({ ...basic, extra: "unapproved" }))).toThrow(/Unsupported/);
    expect(() => parseStudyBackup(pack({ ...basic, "koe-streak": { lastStudyDate: "2026-02-30", currentStreak: 2 } }))).toThrow(/koe-streak/);
    expect(() => parseStudyBackup(" ".repeat(5 * 1024 * 1024 + 1))).toThrow(/too large/);
  });
});


it("exports recognized conversation fields from readable legacy records without leaking extras", () => {
  const history = [{ id: "legacy", language: "ja", level: "N5", startedAt: time,
    legacyPrivate: "DO_NOT_EXPORT",
    messages: [{ role: "user", text: "keep me", hidden: "DO_NOT_EXPORT" }] }];
  const store = { getItem: (key: string) => ["koe-conversations", "koe-conversations-v2"].includes(key)
    ? JSON.stringify(history) : null };
  const raw = createStudyBackup(store, { includeConversations: true });
  expect(raw).not.toContain("DO_NOT_EXPORT");
  const expected = [{ id: "legacy", language: "ja", level: "N5", startedAt: time,
    messages: [{ role: "user", text: "keep me" }] }];
  expect(parseStudyBackup(raw)).toEqual({ "koe-conversations": expected, "koe-conversations-v2": expected });
});

it("previews counts only, leaving omitted sections distinct from empty ones", () => {
  const storage = storageWith({ ...basic, ...conversations, "koe-vocabulary": [] });
  const raw = createStudyBackup(storage, { includeConversations: true });
  expect(previewStudyBackup(raw)).toEqual({
    vocabulary: 0, reviewCards: 1, primaryConversationRecords: 1, legacyConversationRecords: null,
  });
  expect(previewStudyBackup(createStudyBackup(storage)).primaryConversationRecords).toBeNull();
  expect(() => previewStudyBackup(raw.replace('"version": 1', '"version": 2'))).toThrow(/Unsupported/);
});
