import { describe, test, expect, beforeEach } from "vitest";
import {
  addWord,
  getWords,
  getWord,
  updateWord,
  deleteWord,
  searchWords,
  resetStore,
  saveReaderWord,
  type VocabularyItem,
} from "./store";

beforeEach(() => {
  localStorage.clear();
  resetStore();
});

const sampleWord = {
  word: "食べる",
  reading: "たべる",
  meaning: "to eat",
  partOfSpeech: "verb",
  languageCode: "ja" as const,
  contextSentences: ["毎日ご飯を食べる。"],
  tags: ["JLPT N5", "food"],
};

describe("Vocabulary Store", () => {
  describe("addWord", () => {
    test("adds a word and returns it with a generated id and createdAt", () => {
      const result = addWord(sampleWord);
      expect(result.id).toBeDefined();
      expect(typeof result.id).toBe("string");
      expect(result.id.length).toBeGreaterThan(0);
      expect(result.word).toBe("食べる");
      expect(result.reading).toBe("たべる");
      expect(result.meaning).toBe("to eat");
      expect(result.partOfSpeech).toBe("verb");
      expect(result.languageCode).toBe("ja");
      expect(result.contextSentences).toEqual(["毎日ご飯を食べる。"]);
      expect(result.tags).toEqual(["JLPT N5", "food"]);
      expect(result.createdAt).toBeInstanceOf(Date);
    });

    test("assigns unique ids to different words", () => {
      const word1 = addWord(sampleWord);
      const word2 = addWord({ ...sampleWord, word: "飲む" });
      expect(word1.id).not.toBe(word2.id);
    });

    test("defaults reading to null when not provided", () => {
      const result = addWord({
        word: "hola",
        reading: null,
        meaning: "hello",
        partOfSpeech: "interjection",
        languageCode: "es",
        contextSentences: [],
        tags: [],
      });
      expect(result.reading).toBeNull();
    });
  });

  describe("getWords", () => {
    test("returns all words when no language filter is provided", () => {
      addWord(sampleWord);
      addWord({
        word: "hola",
        reading: null,
        meaning: "hello",
        partOfSpeech: "interjection",
        languageCode: "es",
        contextSentences: [],
        tags: [],
      });
      const words = getWords();
      expect(words).toHaveLength(2);
    });

    test("filters words by language code", () => {
      addWord(sampleWord);
      addWord({
        word: "hola",
        reading: null,
        meaning: "hello",
        partOfSpeech: "interjection",
        languageCode: "es",
        contextSentences: [],
        tags: [],
      });
      const jaWords = getWords("ja");
      expect(jaWords).toHaveLength(1);
      expect(jaWords[0].word).toBe("食べる");

      const esWords = getWords("es");
      expect(esWords).toHaveLength(1);
      expect(esWords[0].word).toBe("hola");
    });

    test("returns empty array when no words exist", () => {
      expect(getWords()).toEqual([]);
    });
  });

  describe("getWord", () => {
    test("returns the word with the given id", () => {
      const added = addWord(sampleWord);
      const found = getWord(added.id);
      expect(found).toBeDefined();
      expect(found!.word).toBe("食べる");
    });

    test("returns undefined for non-existent id", () => {
      expect(getWord("non-existent")).toBeUndefined();
    });
  });

  describe("updateWord", () => {
    test("updates specified fields and returns the updated word", () => {
      const added = addWord(sampleWord);
      const updated = updateWord(added.id, {
        meaning: "to eat (food)",
        tags: ["JLPT N5", "food", "common"],
      });
      expect(updated).toBeDefined();
      expect(updated!.meaning).toBe("to eat (food)");
      expect(updated!.tags).toEqual(["JLPT N5", "food", "common"]);
      // Unchanged fields remain
      expect(updated!.word).toBe("食べる");
    });

    test("returns undefined for non-existent id", () => {
      expect(updateWord("non-existent", { meaning: "test" })).toBeUndefined();
    });

    test("persists the update for subsequent reads", () => {
      const added = addWord(sampleWord);
      updateWord(added.id, { meaning: "to eat (updated)" });
      const found = getWord(added.id);
      expect(found!.meaning).toBe("to eat (updated)");
    });
  });

  describe("deleteWord", () => {
    test("removes the word and returns true", () => {
      const added = addWord(sampleWord);
      const result = deleteWord(added.id);
      expect(result).toBe(true);
      expect(getWord(added.id)).toBeUndefined();
      expect(getWords()).toHaveLength(0);
    });

    test("does not discard a word saved by another tab before deletion", () => {
      const added = addWord(sampleWord);
      const key = "koe-vocabulary";
      const latest = JSON.parse(localStorage.getItem(key)!);
      const readerWord = {
        ...latest[0],
        id: "reader-word",
        word: "gato",
        meaning: "cat",
        languageCode: "es",
        contextSentences: ["El gato duerme."],
      };
      localStorage.setItem(key, JSON.stringify([...latest, readerWord]));

      expect(deleteWord(added.id)).toBe(true);
      resetStore();
      expect(getWords()).toMatchObject([{ ...readerWord, createdAt: new Date(readerWord.createdAt) }]);
    });

    test("does not overwrite unreadable storage when deleting a cached word", () => {
      const added = addWord(sampleWord);
      const key = "koe-vocabulary";
      localStorage.setItem(key, "{");

      expect(deleteWord(added.id)).toBe(false);
      expect(localStorage.getItem(key)).toBe("{");
      expect(getWord(added.id)).toBeDefined();
    });

    test("returns false for non-existent id", () => {
      expect(deleteWord("non-existent")).toBe(false);
    });
  });

  describe("searchWords", () => {
    beforeEach(() => {
      addWord(sampleWord); // 食べる - to eat
      addWord({
        word: "飲む",
        reading: "のむ",
        meaning: "to drink",
        partOfSpeech: "verb",
        languageCode: "ja",
        contextSentences: [],
        tags: ["JLPT N5"],
      });
      addWord({
        word: "comer",
        reading: null,
        meaning: "to eat",
        partOfSpeech: "verb",
        languageCode: "es",
        contextSentences: [],
        tags: [],
      });
    });

    test("searches by word text", () => {
      const results = searchWords("食べ");
      expect(results).toHaveLength(1);
      expect(results[0].word).toBe("食べる");
    });

    test("searches by meaning", () => {
      const results = searchWords("drink");
      expect(results).toHaveLength(1);
      expect(results[0].word).toBe("飲む");
    });

    test("searches by reading", () => {
      const results = searchWords("のむ");
      expect(results).toHaveLength(1);
      expect(results[0].word).toBe("飲む");
    });

    test("matches Japanese readings across kana scripts, width, and composition", () => {
      const school = addWord({ ...sampleWord, word: "学校", reading: "がっこう", meaning: "school" });
      const glass = addWord({ ...sampleWord, word: "ｶﾞﾗｽ", reading: null, meaning: "glass" });
      for (const query of ["がっこう", "ガッコウ", "ｶﾞｯｺｳ", "か\u3099っこう"]) {
        expect(searchWords(query, "ja").map((entry) => entry.id)).toEqual([school.id]);
      }
      expect(searchWords("がらす", "ja").map((entry) => entry.id)).toEqual([glass.id]);
    });

    test("folds full-width gloss queries for Japanese only", () => {
      const school = addWord({ ...sampleWord, word: "学校", reading: "がっこう", meaning: "school" });
      addWord({ ...sampleWord, word: "escuela", reading: null, meaning: "school", languageCode: "es" });
      addWord({ ...sampleWord, word: "escola", reading: null, meaning: "school", languageCode: "pt-BR" });
      expect(searchWords("ＳＣＨＯＯＬ").map((entry) => entry.id)).toEqual([school.id]);
      expect(searchWords("SCHOOL").map((entry) => entry.languageCode)).toEqual(["ja", "es", "pt-BR"]);
    });

    test("search is case-insensitive", () => {
      const results = searchWords("DRINK");
      expect(results).toHaveLength(1);
    });

    test("filters by language code when provided", () => {
      const results = searchWords("eat", "ja");
      expect(results).toHaveLength(1);
      expect(results[0].word).toBe("食べる");
    });

    test("returns all matching across languages without filter", () => {
      const results = searchWords("eat");
      expect(results).toHaveLength(2); // 食べる and comer
    });

    test("returns empty array for no matches", () => {
      expect(searchWords("xyz")).toEqual([]);
    });
  });

  describe("localStorage persistence", () => {
    test("persists words to localStorage when adding", () => {
      addWord(sampleWord);
      const stored = localStorage.getItem("koe-vocabulary");
      expect(stored).not.toBeNull();
      const parsed = JSON.parse(stored!);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].word).toBe("食べる");
    });

    test("loads words from localStorage on initialization", () => {
      // Pre-populate localStorage
      const storedWords = [
        {
          id: "vocab-99",
          word: "猫",
          reading: "ねこ",
          meaning: "cat",
          partOfSpeech: "noun",
          languageCode: "ja",
          contextSentences: [],
          tags: [],
          createdAt: new Date().toISOString(),
        },
      ];
      localStorage.setItem("koe-vocabulary", JSON.stringify(storedWords));

      // Reset and reload from localStorage
      resetStore();

      const words = getWords();
      expect(words).toHaveLength(1);
      expect(words[0].word).toBe("猫");
      expect(words[0].createdAt).toBeInstanceOf(Date);
    });

    test("persists deletion to localStorage", () => {
      const added = addWord(sampleWord);
      deleteWord(added.id);
      const stored = localStorage.getItem("koe-vocabulary");
      const parsed = JSON.parse(stored!);
      expect(parsed).toHaveLength(0);
    });

    test("persists updates to localStorage", () => {
      const added = addWord(sampleWord);
      updateWord(added.id, { meaning: "to eat (updated)" });
      const stored = localStorage.getItem("koe-vocabulary");
      const parsed = JSON.parse(stored!);
      expect(parsed[0].meaning).toBe("to eat (updated)");
    });
  });
});

describe("Japanese reader readings", () => {
  test("fills a missing reading without duplicating an already-saved sentence", () => {
    const original = addWord({ ...sampleWord, reading: null });
    expect(saveReaderWord("食べる", "different gloss", original.contextSentences[0], "ja", "  たべる  ")).toBe("saved");
    resetStore();
    expect(getWords("ja")).toEqual([{ ...original, reading: "たべる" }]);
    expect(saveReaderWord("食べる", "different gloss", original.contextSentences[0], "ja", "たべる")).toBe("already-saved");
  });

  test("keeps established readings and glosses when adding new contexts", () => {
    const original = addWord(sampleWord);
    expect(saveReaderWord("食べる", "unused gloss", "夕飯を食べる。", "ja", "べる")).toBe("saved");
    resetStore();
    expect(getWords("ja")).toEqual([{ ...original, contextSentences: [...original.contextSentences, "夕飯を食べる。"] }]);
  });

  test("keeps optional empty readings null and ignores readings for Spanish", () => {
    expect(saveReaderWord("朝", "morning", "朝です。", "ja", "　 ")).toBe("saved");
    expect(saveReaderWord("café", "coffee", "Un café.", "es", "いらない")).toBe("saved");
    resetStore();
    expect(getWords("ja")[0].reading).toBeNull();
    expect(getWords("es")[0].reading).toBeNull();
  });
});
