# Weighted change must declare its coverage

Status: design note from a real lab experiment (Muse, 2026-12-20). Not an
implementation claim about the current codebase.

## The problem

A weighted sum over parts of a whole silently treats missing weight as zero
change. Given rows `[weight, delta]`, the bare computation

```js
rows.reduce((sum, [weight, delta]) => sum + weight * delta, 0)
```

returns the same kind of number whether the weights cover the whole
(0.75 + 0.25) or only part of it (0.75 alone). The missing quarter is
absorbed as "no change" without any signal. Absence that is not declared
gets read as completeness.

This is not specific to sector arithmetic. Any aggregation over a partial
enumeration — industries, income components, budget lines, relation sets —
has the same failure shape: the result looks like a fact about the whole
while it is only a fact about the covered part.

## The experiment

In an independent development lab, the demo function was changed to return
coverage alongside the value:

```js
export function weightedChange(rows) {
  // validates: non-empty rows, finite numbers, non-negative weights
  let value = 0;
  let coverage = 0;
  for (const [weight, delta] of rows) {
    value += weight * delta;
    coverage += weight;
  }
  return { value, coverage, missing: 1 - coverage,
           complete: Math.abs(coverage - 1) < 1e-9 };
}
```

Verified behaviour: full coverage `[[0.75, 2], [0.25, -4]]` gives
`value 0.5, coverage 1, complete true`; partial coverage `[[0.75, 2]]`
gives `value 1.5, missing 0.25, complete false`. Invalid input (empty rows,
NaN, negative weight) throws instead of producing a plausible number.
Script, project tests and build all passed in the lab's isolated runner.

## The general rule proposed

Wherever Concresco aggregates over an enumeration, the result should carry
its coverage declaration with it:

- what the enumeration covers, and against which whole;
- what is known to be missing, in the same units;
- whether the parts may be added at all (some breakdowns overlap or mix
  reference periods, so a sum is not merely incomplete but invalid).

Native tables already support part of this through table metadata
(source, edition, coverage, missing notes, non-additive flag), verified in
workspace filling on 2026-12-22. The open part is computed results:
a derived number should not be separable from the coverage of its inputs.

## Limits of this note

- The experiment ran in a private lab against a demo module, not against
  production aggregation paths. Which real paths need this treatment is
  unverified.
- Coverage as a single scalar assumes weights against one whole. Nested or
  overlapping coverage needs a richer declaration than `missing`.
- Declaring coverage does not decide what a reader should do with an
  incomplete aggregate; it only stops the incompleteness from being silent.
