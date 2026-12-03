# Offline Japanese correction rubric

A grammatically correct rewrite can still teach the wrong thing. For example,
switching “read” to “borrowed” makes a plausible sentence but changes the action.
This small, fictional fixture separates grammar, intended meaning, and whether an
acceptable correction is minimal or a more fluent alternative. The uncertainty
case contrasts a minimal nonpast repair with a rewrite that guesses “tomorrow.”
It does not use
real learner text or a provider.

Generate an unlabeled sheet with `--sheet` and review each candidate. Give one
decision per case and candidate: `accept`,
`reject`, or `clarify` if a recommendation would require guessing the intention.
Use the structure of [the example sheet](../scripts/writing-eval/example-decisions.json)
to record `[caseId, candidateId, decision]` rows. Run from the repository root with Node.js:

```sh
node scripts/writing-eval/score-ja.mjs --sheet
node scripts/writing-eval/score-ja.mjs scripts/writing-eval/example-decisions.json
node --test scripts/writing-eval/score-ja.test.mjs
```

The example intentionally approves one fluent meaning change. The output counts
that separately from overall agreement and shows whether valid minimal edits,
valid alternatives, and clarification cases were handled. Missing or extra
decisions are errors, not omissions. This measures agreement on a small set of
**given candidates**, not live Koe output, benchmark performance, or general
Japanese proficiency. Have a proficient Japanese reviewer confirm labels before
using it to compare systems.
