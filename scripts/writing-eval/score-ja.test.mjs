import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const here = fileURLToPath(new URL(".", import.meta.url));
const run = (filename) => spawnSync(process.execPath, [join(here, "score-ja.mjs"), filename], { encoding: "utf8" });

test("CLI reports a fluent meaning change separately from general agreement", () => {
  const result = run(join(here, "example-decisions.json"));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    counts: {
      examples: 8, agreed: 7, validMinimal: 3, acceptedMinimal: 3,
      validAlternative: 1, acceptedAlternative: 1, meaningChanges: 2,
      falseApprovalsOfMeaningChanges: 1, uncertain: 1, requestedClarification: 1,
    },
    mismatches: [{ case: "reading-at-library", candidate: "borrow", expected: "reject", actual: "accept" }],
  });
});

test("CLI rejects incomplete, unknown and invalid decisions without a report", () => {
  const dir = mkdtempSync(join(tmpdir(), "koe-ja-eval-"));
  try {
    const filename = join(dir, "decisions.json");
    const input = readFileSync(join(here, "example-decisions.json"), "utf8");
    for (const change of [
      (rows) => { rows.pop(); },
      (rows) => { rows.push(["unknown", "candidate", "accept"]); },
      (rows) => { rows.push(rows[0]); },
      (rows) => { rows[0][2] = "maybe"; },
    ]) {
      const rows = JSON.parse(input);
      change(rows);
      writeFileSync(filename, JSON.stringify(rows));
      const result = run(filename);
      assert.equal(result.status, 2);
      assert.equal(result.stdout, "");
      assert.match(result.stderr, /decision|case/i);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


test("CLI can emit reviewer cases without expected scores or labels", () => {
  const result = run("--sheet");
  assert.equal(result.status, 0, result.stderr);
  const cases = JSON.parse(result.stdout);
  assert.equal(cases.length, 3);
  assert.deepEqual(cases[0].candidates[0], { id: "particle", text: "図書館で本を読みました。" });
  assert.equal(cases[2].intent, null);
  assert.equal(cases[2].learner, "学校に行きますです。");
  assert.deepEqual(cases[2].candidates, [
    { id: "choose-tomorrow", text: "明日、学校に行きます。" },
    { id: "keep-nonpast", text: "学校に行きます。" },
  ]);
});
