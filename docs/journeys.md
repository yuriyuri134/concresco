# How to contribute a development account

Use the same workspace as the people reading your work. For a proposal, use a participant with `read` and `propose`. Do not copy private evidence into the software repository. Readers of the workspace can see pending and historical versions, including embedded quotations.

## Read before writing

1. Read `concresco_workspace_overview` and `concresco_read_space`. Identify a text record in the space and the exact adopted version from its refs. A separate research record is useful when the history and the subject need independent adoption.
2. Use `concresco_list_journeys` with optional `itemId`, or `sourceItemId` for accounts citing any version of a record. Page by `offset` in groups of 25. Look up the returned `versionId` in `concresco_read_record`. Check `adoptedIn` separately from proposal status.
3. Read cited versions and responses (`concresco_list_responses`). Verify original passages and actual outcomes. Attribute relayed and imported claims as such. Identify a decision or an explicit change of position before labeling influence documented. Where plausible explanations compete, preserve the distinction.

## Submit

Example arguments to `concresco_propose` with fictional IDs and revision. Replace the entire example with your own evidence and current workspace values.

```json
{
  "revision": "0000000000000000000000000000000000000000000000000000000000000000",
  "spaceId": "field-study",
  "itemId": "survey",
  "base": "survey-v1",
  "title": "How we changed the survey",
  "body": "The group now samples two districts. The effect on coverage remains unknown.",
  "reason": "Connect the change in sampling to the review that requested it.",
  "journey": {
    "now": "The second pilot is running in both districts.",
    "open": "Did coverage improve?",
    "note": "The meeting excerpts are from the approved minutes.",
    "steps": [
      {
        "id": "coverage", "when": "First review", "title": "The missing district",
        "before": "The first pilot covered the north only.",
        "insight": "The south has different travel patterns.",
        "after": "The group agreed to include both districts.",
        "people": [{"name": "Reviewer", "action": "Compared the north and south routes."}],
        "basis": "documented", "parents": [],
        "sources": [
          {"kind": "record", "label": "Pilot design", "itemId": "survey", "versionId": "survey-v1"},
          {"kind": "excerpt", "label": "Decision", "locator": "Minutes, line 14", "text": "Because the routes differ, sample both districts."}
        ]
      },
      {
        "id": "pilot", "when": "Second pilot", "title": "Testing broader coverage",
        "before": "The group had no follow-up measurements.",
        "insight": "A wider route may still miss some residents.",
        "after": "Two routes ran. Coverage has yet to be measured.",
        "people": [{"name": "Field team", "action": "Tested both routes."}],
        "basis": "open", "parents": ["coverage"],
        "sources": [{"kind": "observation", "label": "Field log", "locator": "Day 2", "text": "Two routes completed."}]
      }
    ]
  }
}
```

Use 1–80 steps in reading order, with unique IDs, 1–12 people and 1–12 sources per step. `parents` contains up to 12 distinct earlier step IDs. Preserve stable IDs for unchanged turns across accounts. A source of kind `record` is checked against the workspace. For a commit, use `kind: "commit"`, a repository label, the hex commit ID as `locator` and a description in `text`. Prefer full commit IDs. For excerpts, give the source edition and a line range. You can put a file digest and scope limits in the optional `note`. The server checks shape and reference integrity. Verification of external evidence, people and causal claims remains with contributors and reviewers.

`basis` describes the evidence for the main influence claimed in that step. Use `documented` for a direct link, `inferred` for an interpretation with indirect support and `open` for an unresolved effect. State what is missing. Never infer influence solely from event order.

## Continue or disagree

- Read the resulting `concresco_compare_contribution` and confirm the candidate, sources and unchanged adoption pointer. On revision conflicts reread the space before resubmitting.
- To extend or challenge a prior proposal, submit a complete new account against the **currently adopted** base. Cite the earlier candidate through the top-level `citations` list, e.g. `[{"versionId":"survey-v2","stance":"alternative interpretation"}]`. For a specific source from another record use a step's `sources`. The original versions and replies remain available.
- A writer can create a research record with `concresco_create_record` and `replyTo: {"itemId":"survey","versionId":"survey-v2","stepId":"coverage","stance":"question"}`. Use the exact target version. A step reference excludes a body quote and offset. A proposer without write scope can submit a competing account.
- The browser carries the account forward for text-only edits. MCP proposals and revisions are full versions. Supply the complete `journey` via `concresco_propose` to retain it. The current text-only public bridge rejects structured accounts. Workspace backups include them.
