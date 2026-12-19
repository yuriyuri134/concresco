# Concresco — evolving architecture

## Working intent

An open environment in which humans, AI, groups and other participants can research, represent, create, change and develop things of arbitrary kinds. An object, question, observation, activity, work or relationship may be a starting point. None is a universal root. Develop each part in practice and discover shared mechanisms from real needs. Parts can emerge, split, overlap and be reorganized; this is not a frozen module taxonomy.

Current design areas (candidate, not implementation claims):

| Area | Direction |
|---|---|
| Things and spaces | Identity, boundaries, organisation, parts, relationships |
| Representation and understanding | Observations, data, claims, models, heterogeneous representations |
| Research and exploration | Problems, inquiry, experimentation, discovery |
| Proposals and creation | Designs, artifacts, possibilities |
| Action and feedback | Implementation, real observations, outcomes |
| Contribution and evolution | Versioning, differences, branches, adoption, synthesis and disagreement |
| Participants and governance | Identity, collaboration, authority and responsibility |
| Capability and extension | Tools, computation, programmable and extensible environment |
| Presentation and interaction | Views, interfaces and modes of operation |

## Judgments developed through the prototypes

- v0.1: an independent record can be referenced by several spaces. Each space chooses its own adopted version. A record is not owned by the one space currently showing it.
- v0.2: space organisation is distinct from record content and from the represented object's real structure. Space parts can overlap, and their composition has its own history and candidate versions. A branch can continue developing instead of merely being archived. Current part expansion is a local DAG, not a universal ontology. Structural snapshots are not full historical content snapshots.
- v0.3: the same version/proposal mechanism can carry a native representation as well as prose, without reducing a dataset to text. The table adapter currently supports numeric and text columns and ordered rows. The choice of a `payload.type` is a local implementation experiment, not a universal domain schema. A calculation creates a distinct dataset, names the engine, operation, input columns and exact input version. Manual edits create a new version without inheriting the original run claim. The input may subsequently change without rewriting the historical result. Imported run metadata is a claim, not trusted external execution evidence. Text/row diffs are not semantic merge. Floating-point numbers follow JS arithmetic.

## Open questions revealed by development

How should multiple native representations of the same thing coexist without conflating the object and its descriptions? How should input/output types, provenance and independent executable components connect? When should views themselves be independently versioned and shared? How do we compare and combine branches whose data structures differ? How do participants share a real workspace with clear access boundaries? These questions are connected, not a mandatory serial research workflow.

## v0.4 runtime foundation

The Node process exposes the application API and an authenticated Streamable HTTP MCP adapter. The browser and CLI use the application API. The standalone stdio MCP adapter forwards calls with its own credential. Both MCP adapters use the same domain operations. Trusted local editors can use a version-checked snapshot (`browserSave`) to carry existing editing interactions across this boundary while keeping `item.kind` and `space.createdAt` immutable, protecting append-only history across items, spaces, relations, record contributions, and space structure proposals/head transitions, and tying every `space.refs` pointer update to a matching `open -> adopted` contribution transition. Linking existing records or removing references uses the dedicated `reference` and `unreference` operations with server-side structure-membership checks and provenance, while independent agents use granular actions.

Workspace content is stored as independently addressable record, space, relation, proposal, and event artifacts. A revision manifest carries stable IDs and immutable artifact digests. The store installs artifacts before atomically adding the next revision on the expected base. This preserves history across restarts and rejects concurrent writes against the same revision. A filesystem with atomic hard links, such as NTFS, is required. The initial implementation verifies the entire read snapshot, keeps prior revisions as checkpoints, and uses full-text matching across record versions without a separate index.

A transactional database could reduce write amplification and provide faster queries. It would need whole-workspace export and an explicit authority for each representation. A shared remote backend would add deployment, authenticated network access, and multi-participant operations. Phase one uses the local file store for inspectability and recoverability. The application and protocol boundaries allow either storage change without treating Git commits as workspace versions.

Participant credentials authorize individual operations and supply the actor for provenance. Imported historic authors remain historical claims. Workspace storage revisions, record versions, space-structure versions, contribution decisions and Git references remain distinct. The Git adapter uses a deliberately selected text artifact with an approved digest; both `share-prepare` and `share-publish` run through the workspace service and enforce the `publish` scope plus workspace contribution origin (outside Concresco, direct OS `git`/`gh` commands remain bounded by local OS/GitHub credentials). Bringing a contribution back from a PR is verified on the server against `CONCRESCO_PUBLIC_REPO` before stamping `verified: true` GitHub provenance, creating a pending contribution without changing adoption pointers.

The runtime remains loopback-only. By default, local browser access uses a per-process `HttpOnly; SameSite=Strict` session cookie scoped to `/api/v1` with `Host`, `Origin`, and `Sec-Fetch-Site` checks (opt out with `CONCRESCO_REQUIRE_BROWSER_TOKEN=1`), while MCP, CLI, and explicit `Authorization: Bearer` requests always enforce scoped credentials without cookie escalation. Search uses a bounded result set, and the browser periodically checks for a newer workspace revision. Authenticated remote deployment, richer indexing, live collaboration, additional connectors and controlled extensions are later-stage work. The runtime exposes no arbitrary code execution; the bounded table calculation engine (`concresco-table-v1`: `summary` and `multiplier`) is exposed uniformly across browser, HTTP API, CLI, and MCP with exact input-version provenance.

## Accounts of development

An optional `journey` on a text version is an authored account. A contribution proposes the entire version against the space's current base. There is no global canonical timeline or new adoption mechanism. The ordered steps form a local acyclic graph through explicit earlier-step references. Multiple earlier inputs and divergent continuations are possible. Time labels, adjacent steps, replies, and Git commits alone confer no causal meaning.

Workspace citations use immutable item and version IDs. Other evidence is attributed text with a locator. Names in an account are claims about participation. The service stamps the contributor who submitted the version. Readers can reply to a single step on that exact version or propose an alternative. Discovery and reverse references are derived from the current snapshot. The browser prioritizes currently referenced accounts, then open proposals, and keeps historical alternatives selectable. This ordering does not rank interpretations by truth.

See [the authoring contract](journeys.md) for fields, examples, permission boundaries and verification.
