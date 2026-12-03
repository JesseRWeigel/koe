import { readFileSync } from "node:fs";

const allowed = new Set(["accept", "reject", "clarify"]);


function score(fixtures, decisions) {
  if (!Array.isArray(decisions)) throw new Error("Expected an array of decision rows");
  const answers = new Map();
  for (const [index, entry] of decisions.entries()) {
    if (!Array.isArray(entry) || entry.length !== 3 ||
        typeof entry[0] !== "string" || typeof entry[1] !== "string" ||
        !allowed.has(entry[2])) {
      throw new Error(`Invalid decision at row ${index + 1}`);
    }
    const [caseId, candidateId, decision] = entry;
    const key = JSON.stringify([caseId, candidateId]);
    if (answers.has(key)) throw new Error(`Duplicate decision at row ${index + 1}`);
    answers.set(key, decision);
  }
  const counts = {
    examples: 0,
    agreed: 0,
    validMinimal: 0,
    acceptedMinimal: 0,
    validAlternative: 0,
    acceptedAlternative: 0,
    meaningChanges: 0,
    falseApprovalsOfMeaningChanges: 0,
    uncertain: 0,
    requestedClarification: 0,
  };
  const mismatches = [];
  for (const row of fixtures) {
    for (const candidate of row.candidates) {
      const key = JSON.stringify([row.id, candidate.id]);
      if (!answers.has(key)) throw new Error(`Missing decision: ${row.id}/${candidate.id}`);
      const actual = answers.get(key);
      answers.delete(key);
      let expected = "reject";
      if (candidate.meaning === "uncertain") {
        expected = "clarify";
        counts.uncertain++;
        counts.requestedClarification += Number(actual === "clarify");
      } else if (candidate.meaning === "changes") {
        counts.meaningChanges++;
        counts.falseApprovalsOfMeaningChanges += Number(actual === "accept");
      } else if (candidate.grammar === "well-formed") {
        expected = "accept";
        if (candidate.style === "minimal") {
          counts.validMinimal++;
          counts.acceptedMinimal += Number(actual === "accept");
        } else {
          counts.validAlternative++;
          counts.acceptedAlternative += Number(actual === "accept");
        }
      }
      counts.examples++;
      counts.agreed += Number(actual === expected);
      if (actual !== expected) {
        mismatches.push({ case: row.id, candidate: candidate.id, expected, actual });
      }
    }
  }
  if (answers.size) throw new Error("Unknown candidate decision");
  return { counts, mismatches };
}

try {
  if (process.argv.length !== 3) throw new Error("Usage: node scripts/writing-eval/score-ja.mjs --sheet|DECISIONS.json");
  const fixtures = JSON.parse(readFileSync(new URL("./ja.json", import.meta.url), "utf8"));
  const input = process.argv[2];
  const output = input === "--sheet"
    ? fixtures.map(({ id, intent, learner, candidates }) => ({
        id, intent, learner, candidates: candidates.map(({ id, text }) => ({ id, text })),
      }))
    : score(fixtures, JSON.parse(readFileSync(input, "utf8")));
  console.log(JSON.stringify(output, null, 2));
} catch (error) {
  console.error(error instanceof SyntaxError ? "Invalid JSON in decision sheet or fixture" : error.message);
  process.exitCode = 2;
}
