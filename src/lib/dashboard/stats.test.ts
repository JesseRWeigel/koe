import { describe, test, expect, beforeEach, vi, afterEach } from "vitest";
import {
  getDashboardStats,
  recordReview,
  recordConversation,
  resetStats,
} from "./stats";
import { resetStore, addWord } from "@/lib/vocabulary/store";

describe("Dashboard Stats", () => {
  beforeEach(() => {
    localStorage.clear();
    resetStore();
    resetStats();
  });

  afterEach(() => vi.restoreAllMocks());

  test("reads the latest persisted metrics before recording another tab's review", () => {
    localStorage.setItem("koe-review-stats", JSON.stringify({ correct: 2, total: 3 }));
    localStorage.setItem("koe-streak", JSON.stringify({
      lastStudyDate: new Date().toISOString().split("T")[0], currentStreak: 7,
    }));
    expect(getDashboardStats("ja")).toMatchObject({ retention: 66.67, streakDays: 7 });
    // A second tab can change the durable count again after this read.
    localStorage.setItem("koe-review-stats", JSON.stringify({ correct: 3, total: 4 }));
    recordReview(false);
    expect(JSON.parse(localStorage.getItem("koe-review-stats")!)).toEqual({ correct: 3, total: 5 });
    expect(getDashboardStats("ja")).toMatchObject({ retention: 60, streakDays: 7 });
  });

  test("does not overwrite persisted review metrics when their read is denied", () => {
    const previous = JSON.stringify({ correct: 4, total: 5 });
    localStorage.setItem("koe-review-stats", previous);
    const getItem = Storage.prototype.getItem;
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key) {
      if (key === "koe-review-stats") throw new DOMException("Denied", "SecurityError");
      return getItem.call(this, key);
    });
    expect(() => recordReview(true)).not.toThrow();
    spy.mockRestore();
    expect(localStorage.getItem("koe-review-stats")).toBe(previous);
  });

  test("does not crash or erase malformed stored metrics", () => {
    localStorage.setItem("koe-review-stats", "null");
    localStorage.setItem("koe-streak", "{}");
    expect(() => resetStats()).not.toThrow();
    expect(() => recordReview(true)).not.toThrow();
    expect(getDashboardStats("ja")).toMatchObject({ retention: null, streakDays: 0 });
    expect(localStorage.getItem("koe-review-stats")).toBe("null");
    expect(localStorage.getItem("koe-streak")).toBe("{}");
  });

  test("returns zero stats when no data", () => {
    const stats = getDashboardStats();
    expect(stats.wordsLearned).toBe(0);
    expect(stats.dueToday).toBe(0);
    expect(stats.retention).toBeNull();
    expect(stats.conversations).toBe(0);
  });

  test("wordsLearned counts vocabulary items", () => {
    addWord({
      word: "猫",
      reading: "ねこ",
      meaning: "cat",
      partOfSpeech: "noun",
      languageCode: "ja",
      contextSentences: [],
      tags: [],
    });
    addWord({
      word: "犬",
      reading: "いぬ",
      meaning: "dog",
      partOfSpeech: "noun",
      languageCode: "ja",
      contextSentences: [],
      tags: [],
    });

    const stats = getDashboardStats();
    expect(stats.wordsLearned).toBe(2);
  });

  test("wordsLearned filters by language when provided", () => {
    addWord({
      word: "猫",
      reading: "ねこ",
      meaning: "cat",
      partOfSpeech: "noun",
      languageCode: "ja",
      contextSentences: [],
      tags: [],
    });
    addWord({
      word: "gato",
      reading: null,
      meaning: "cat",
      partOfSpeech: "noun",
      languageCode: "es",
      contextSentences: [],
      tags: [],
    });

    const jaStats = getDashboardStats("ja");
    expect(jaStats.wordsLearned).toBe(1);

    const allStats = getDashboardStats();
    expect(allStats.wordsLearned).toBe(2);
  });

  test("recordReview tracks reviews and calculates retention", () => {
    recordReview(true); // correct
    recordReview(true); // correct
    recordReview(false); // incorrect

    const stats = getDashboardStats();
    expect(stats.retention).toBeCloseTo(66.67, 0);
  });

  test("retention is null with no reviews", () => {
    const stats = getDashboardStats();
    expect(stats.retention).toBeNull();
  });

  test("recordConversation increments count", () => {
    recordConversation();
    recordConversation();
    recordConversation();

    const stats = getDashboardStats();
    expect(stats.conversations).toBe(3);
  });

  test("dueToday returns count of words added (all new cards are due)", () => {
    addWord({
      word: "猫",
      reading: "ねこ",
      meaning: "cat",
      partOfSpeech: "noun",
      languageCode: "ja",
      contextSentences: [],
      tags: [],
    });

    const stats = getDashboardStats();
    // New words are immediately due for first review
    expect(stats.dueToday).toBe(1);
  });

  test("stats include streakDays", () => {
    const stats = getDashboardStats();
    expect(stats).toHaveProperty("streakDays");
    expect(typeof stats.streakDays).toBe("number");
  });

  describe("localStorage persistence", () => {
    test("conversations count persists via localStorage", () => {
      recordConversation();
      recordConversation();

      // Verify it was saved to localStorage
      const stored = localStorage.getItem("koe-conversation-count-v2");
      expect(stored).toBe("2");

      // Reset in-memory state and reload
      resetStats();

      const stats = getDashboardStats();
      expect(stats.conversations).toBe(2);
    });

    test("review stats persist via localStorage", () => {
      recordReview(true);
      recordReview(true);
      recordReview(false);

      // Verify saved to localStorage
      const stored = localStorage.getItem("koe-review-stats");
      expect(stored).not.toBeNull();
      const parsed = JSON.parse(stored!);
      expect(parsed.correct).toBe(2);
      expect(parsed.total).toBe(3);

      // Reset in-memory state and reload
      resetStats();

      const stats = getDashboardStats();
      expect(stats.retention).toBeCloseTo(66.67, 0);
    });

    test("words learned comes from persisted vocabulary store", () => {
      addWord({
        word: "猫",
        reading: "ねこ",
        meaning: "cat",
        partOfSpeech: "noun",
        languageCode: "ja",
        contextSentences: [],
        tags: [],
      });

      // Reset vocabulary in-memory store (simulating page reload)
      // The store should reload from localStorage
      resetStore();

      const stats = getDashboardStats();
      expect(stats.wordsLearned).toBe(1);
      expect(stats.dueToday).toBe(1);
    });
  });
});
