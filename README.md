# Concresco

An open environment for collective creation and evolution.

开放的、多主体共同认识、创造与发展事物的软件环境。对象、问题、观察、活动等都可以成为起点。当前是独立项目的本地原型，尚不是联网协作产品。

## Run

- Node.js 18+ (build / tests); Python 3 (local HTTP server, optional).
- `npm run build` generates `dist/Concresco.html`, a standalone browser file, with no dependencies.
- `npm test` runs the focused native-table tests.
- `npm start` serves the source tree at http://localhost:8000/ (local development; do not expose to untrusted networks).

Standalone and served versions use the browser's local storage, which can differ by file/origin. Export JSON before upgrading. Imports replace local data; they do not merge.

## Versions

- v0.1: independent records, multi-space references, record versions, proposals, simple simulator.
- v0.2: versioned space composition, shared membership, structural proposals and continuing branches.
- v0.3: typed native tables with versioned contents; row-level textual comparison; two bounded calculations with exact input-version references; separated source files.

Read [architecture notes](docs/architecture.md) for working design judgments and unresolved questions. The initial example data are synthetic, not a real economy or official project consensus. The app does not execute arbitrary code, authenticate participants, or provide remote sharing, access control, or automatic semantic merge.

## Collaboration

Git tracks the software and its design notes. Browser records/data are separate and are not automatically synchronized with Git. Do not commit exported private data or credentials. For code changes, use a branch and describe the actual change to the product, its motivation, and limitations. Different design proposals may coexist. No fixed workflow is required.
