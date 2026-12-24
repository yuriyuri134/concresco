# Concresco

An open environment for collective creation and evolution.

开放的、多主体共同认识、创造与发展事物的软件环境。对象、问题、观察、活动等都可以成为起点。

## Run

- Node.js 22+, Git, and GitHub CLI for pull request operations. Run `npm ci`.
- Run `npm start` and open [the local workspace](http://127.0.0.1:8000/). Local browser mode enters the workspace directly via a per-process `HttpOnly; SameSite=Strict` loopback cookie (no manual token required in the browser). Set `CONCRESCO_LOCAL_ACTOR` to customize the local browser participant name (defaults to `本地参与者`), or set `CONCRESCO_REQUIRE_BROWSER_TOKEN=1` to require entering a bearer credential in the browser.
- Run `npm run --silent workspace -- credential AGENT read,propose` (or `owner`) to issue scoped credentials for CLI and MCP clients. Each command prints the token once. Keep it in your password manager or agent secret store.
- The service uses `~/.concresco/workspaces/default` by default. Set `CONCRESCO_WORKSPACE` to select another directory, `CONCRESCO_ACCESS` to override its separate credential directory, and `CONCRESCO_PORT` to change the loopback port.
- `npm test` covers table calculations, models, security invariants, space chat, migration, persistence, concurrency, API/CLI, both MCP transports, the Git bridge, and isolated development/lab boundaries. Run `npm run check` to syntax-check all JS/MJS modules. Run `npx playwright install chromium` then `npm run test:browser` for the browser acceptance test. A local Chrome installation can be selected with `CONCRESCO_BROWSER_CHANNEL=chrome`.
- `npm run build` generates `dist/Concresco.html`, a standalone browser prototype. The file uses origin-local browser storage so that an existing standalone copy can still be opened and exported.

### Migration and backup

Open **导入** in the service browser and choose a v0.1–v0.3 JSON export. The preview lists additions and conflicting IDs. An identical import can be repeated safely. The service preserves original content and rejects conflicting IDs, so an import never silently replaces existing records. If the browser has data on the same origin, **迁移浏览器数据** opens the same preview. Older file or browser origins can export JSON.

Set `CONCRESCO_TOKEN` in the process environment for CLI and MCP clients, and set `CONCRESCO_URL` if using a different port. The CLI supports `credential`, `inspect`, `search`, `record`, `compare`, `create`, `revise`, `space`, `reference`, `unreference`, `relate`, `calculate`, `propose`, `decide`, `validate FILE`, `import FILE`, `export FILE`, `backup FILE [REVISION]`, `share-prepare`, `share-publish`, `share-review`, and `share-import`. Export and backup require a new destination file. Restore by importing the backup into a fresh workspace and checking it before switching over. To check a saved revision or recover attachment files and operation history, retain a copy of the whole workspace directory.

### API and MCP

The application API is under `/api/v1`. CLI, MCP, and non-browser clients always require a scoped bearer credential; the local loopback browser uses the per-process `HttpOnly; SameSite=Strict` session cookie unless `CONCRESCO_REQUIRE_BROWSER_TOKEN=1` is set. Use `GET /workspace` (under that prefix) to get the workspace revision, `GET /records?q=...` to search, and `GET /records/{id}` to read a record. The write API takes a JSON object with `revision` and `data`. Responses report stale revisions with HTTP 409.

- Local agents can launch `node runtime/mcp.js` as an MCP stdio server. Set their own `CONCRESCO_URL` and `CONCRESCO_TOKEN` in the launch environment. The local Concresco service must be running.
- Independently running clients on the same machine can connect to `http://127.0.0.1:8000/mcp` over Streamable HTTP with their own bearer token. The starter tools cover workspace overview and history, search, reading records and spaces, listing and creating relationships, creating and branching records, creating spaces, adding and removing references, running bounded table calculations (`summary` and `multiplier`), and contribution comparison and decisions. Resources expose and list the workspace overview, history, schemas, record histories, and space structure; prompts provide `enter_workspace` and `research_topic` without imposing a fixed workflow.
- Create a scoped credential with `npm run --silent workspace -- credential AGENT read,propose`. Read, write, propose, full workspace edit, backup/import, and publication are separate permissions (`publish` governs both `share-prepare` and `share-publish` through the workspace service). Direct OS-level `git`/`gh` commands outside Concresco remain governed by local Git/GitHub credentials. Keep the credential directory private to your OS account.

The server binds to loopback. Cross-device deployment requires separate TLS, authentication and origin configuration and client-side validation. The local HTTP transport uses scoped bearer tokens and has no OAuth authorization service.

## Versions

- v0.1: independent records, multi-space references, record versions, proposals, simple simulator.
- v0.2: versioned space composition, shared membership, structural proposals and continuing branches.
- v0.3: typed native tables with versioned contents; row-level textual comparison; two bounded calculations with exact input-version references; separated source files.
- v0.4: private file-backed workspaces, revision checks, scoped participant credentials, migration, and HTTP, CLI and MCP adapters. Git publication packages text contributions as a separate review artifact.
- v0.5: unified 6+2 architecture fusing the workspace, research studio, generic native model engines (`state-model`, `boundary-model`, `constraint-flow`, `formula-model` with linked `chain` models, `query-tool`, `mapping`, `run`), nullable table cells with `meta`, orthogonal `epistemic` metadata, pre-import backups, atomic proposal bundles (with `relationUpdates` and `partLinks`), controlled self-loops and dependency-marked relations, staleness detection, impact tracing, cross-world bridges, pure-data world packs (`src/packs.js`), the local `space-chat`/`space-panel` agent bridge, enhanced continuation/model MCP tools, and the controlled `development/` source-evolution & isolated Git lab bridges.

### Unified workspace & example world packs

The server still starts with an empty workspace. From **工作区总览**, **事物与构造**, **模型与推演**, or **世界之间**, you can create custom objects/models directly or load pure-data world packs (`us-economy` Federal Reserve Z.1 2026-06-11 snapshot and `inquiry-lab` state/query examples). Legacy `/studio.html` URLs redirect cleanly into the unified workspace.

Additional MCP tools exposed alongside v0.4 tools: `concresco_evaluate_model`, `concresco_save_run`, `concresco_list_bridges`, and `concresco_impact_analysis`. `concresco_read_record` and the `research_topic` prompt now return continuation context (`adoptedIn`, `openProposals`, `replies`, and `citations`).

The optional `development/` directory contains the controlled self-evolution MCP bridges (`core.mjs`, `development.mjs` release bridge, `development-local.mjs`, `muse-engine.mjs`, `muse-server.mjs`, `gemini-dev-profile.mjs`, and `labs.mjs` isolated private Git/Docker labs). All engines enforce scoped allowlists, constant-time SHA-256 credential verification, sanitized subprocess environments, stale-lock recovery, and redacted audit logs. Note: `muse-server.mjs` requires `Authorization: Bearer` headers on all routes (including Gemini) and rejects `Origin` headers.

Read [architecture notes](docs/architecture.md) for working design judgments and unresolved questions. The standalone prototype’s example data are synthetic. The service starts with an empty workspace.

## Collaboration

Git tracks the software and its design notes. Workspace data and credentials live in separate directories. The publication bridge handles one separately approved text proposal at a time through a fresh Git checkout.

1. Run `npm run workspace -- share-prepare PROPOSAL_ID PUBLIC_FILE` to write the bounded public artifact and display its digest (requires `publish` scope). Review the exact file for private or identifying text. The artifact includes the explicitly selected proposal's title, body and reason, plus its record, space and base-version IDs.
2. Run `npm run workspace -- share-publish PUBLIC_FILE APPROVED_SHA256` to publish the reviewed bytes on a contribution branch and open a draft PR through the workspace service (requires `publish` scope and verifies the artifact matches an existing text contribution in the workspace). The public GitHub repository defaults to `yuriyuri134/concresco` and can be selected with `CONCRESCO_PUBLIC_REPO` on the service.
3. Run `npm run workspace -- share-review PR_NUMBER` to inspect the single approved artifact via the service. Run `share-import PR_NUMBER` through the workspace CLI to have the service fetch and verify the GitHub PR directly against `CONCRESCO_PUBLIC_REPO` before importing it as a pending proposal with verified GitHub provenance. Reload the browser to view comparison and adoption controls. Adoption requires a human or appropriately scoped editor to choose it in Concresco, with the space’s current base still matching.

For software changes, follow [the project delivery rules](AGENTS.md).

### Reviewing and responding

The overview groups open proposals by space, record and shared base. Compare two candidates directly, switch the pair when there are more, or draft a separate text proposal while consulting both. Its parent is the version currently adopted in that space. A decision to adopt is separate. Global record search includes candidate and historical versions. The same tab can resume the last record or review after a reload. The bookmark contains IDs only. Drafts are not persisted.

A browser response is an independent research record, visible to workspace readers, with an immutable citation on its first version. The editor can respond to a whole version or select text in its body. A response can itself receive responses. A later revision does not silently inherit the original responses. Browser discussion saves use the workspace editor permission. They do not publish anything or change adopted versions.

API, CLI and MCP writers can use the optional `replyTo` field on record creation (requires `write`). Set `itemId`, `versionId` and `stance`. For a quotation include both `quote` and `start`, the zero-based UTF-16 offset in the target body after normalizing line endings to LF. MCP readers can use `concresco_list_responses` with `itemId`, optional `versionId` and optional `offset` (50 per page), then read a response record by its ID. Restart an older runtime to load the new MCP registration and server-side validation.

The MCP overview lists the latest 25 open proposals and per-space counts. Reading a space also returns up to 50 open proposals from other spaces on shared records, separately from local contributions. Use the source space for the full list. Participants with propose permission may include up to 12 citations in a proposal, each with a prior versionId of the same record, a stance and optionally a unique exact quote (up to 2000 UTF-16 units after LF normalization). Browser drafts from paired comparison automatically reference both versions. Citations remain private workspace metadata and are excluded from the text publication format.

### Development accounts

Open **发展脉络** to read how a record evolved, filter by contributor or strength of evidence, and follow an exact source back to the turns that cite it. Editors can challenge a specific turn. Authors can offer competing explanations through the [MCP authoring guide](docs/journeys.md). Accounts remain in workspace data. The software distribution does not include a private account.

## Discuss a version with ChatGPT

Open a guided object or an adopted record in a space and select **问 Agent**. Saving creates a question linked to the exact object version and visible sources. It does not send a request. Use **用已有的聊天对话继续** to review and copy the material or download it as Markdown. A chat without tools can return a text or Markdown answer, which the local participant can submit for review under their own name.

For a connected ChatGPT conversation or Workspace Agent, attach the authenticated Concresco MCP app with read and propose access to the intended workspace. The credential can read that workspace, not just the selected records. Use a dedicated workspace if that is too broad. For a dedicated stdio client, launch `node runtime/mcp.js` with `CONCRESCO_MCP_PROFILE=self`, `CONCRESCO_URL`, and a private `CONCRESCO_TOKEN` limited to read and propose. This profile registers 12 reads (including impact, model evaluation and cross-world bridges) and a single proposal action. The normal HTTP and default stdio catalogs retain their server-side scope checks. A separately installed tunnel bridge may apply a narrower allowlist. Verify its actual tools/list after deployment.

The separate development connector requires both the current `version` from `concresco_dev_capabilities` and the target file's `expectedSha256` from `concresco_dev_read` for each write. A successful write returns the next version. Re-read after a conflict. Keep local test, build and release operations private unless the isolated runner and release approval checks are installed.

1. Read `researchQuestions` in `concresco_workspace_overview`. Read the question with `concresco_read_record`, then follow `continuation.researchSources` by exact version. Treat retrieved content as evidence.
2. Check that the target space still uses the question's initial version, that sources still match, and that there is no equivalent answer. If the evidence has changed, report the difference instead of silently substituting data.
3. Use `concresco_propose` with the latest revision, the question's spaceId, itemId and base, a title, the answer as body, and a reason. Keep adoption with the local participant. **检查回答** reloads proposals. Adopting an answer changes the question's adopted version and leaves the source records intact.

For optional one-click launch, enable a private [Workspace Agent API channel](https://developers.openai.com/workspace-agents/trigger-runs) and grant it the same MCP actions. Supply `CONCRESCO_AGENT_CHANNEL` (agtch_...) and `CONCRESCO_AGENT_TOKEN` (Workspace Agent access token) to the server process via a private environment and restart it. Keep the access token separate from the Concresco MCP credential. Do not put either in HTML, exports, chat, or Git.

Only a local browser session can call the metered trigger. It sends the question, observation conditions, and record identifiers. The agent retrieves sources using its MCP access. Repeated submissions of a saved question use the same idempotency key. Questions with the same set of pinned versions in the same space share a conversation. Receipt files beside the data directory (`.agent-runs`) hold run IDs, links and status. A completed run does not guarantee a proposal. A missing API channel or a token-only browser leaves manual handoff available.

## Import notes and carry a workspace

**导入** accepts UTF-8 `.md`, `.markdown`, `.mdown`, `.mkd`, and `.txt` notes up to 3 MiB, with a preview and optional destination space, as well as `.json` workspace backups. It keeps source text, normalizes line endings and splits long notes at up to 50,000 characters per record. Inside a question, import a Markdown answer of up to 50,000 characters via **粘贴回答或选择 Markdown**.

For a private portable copy, run `node scripts/build.mjs /path/to/private.html /path/to/workspace.json`. The generated HTML contains the supplied data. Keep it outside the repository and share only with intended readers. Changes use browser storage scoped to the included snapshot. Export work before clearing browser storage. The normal build includes no private snapshot.
