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

Current implementation is browser-local, including identity and storage. The next substantial product direction is real shared persistence and participant access, alongside further native representations and controllable computation. Do not infer server-side trust from local author names. GitHub integration is about this project's software source, not a substitute for Concresco's own collaboration mechanisms.
