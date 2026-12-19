# FrostLink ❄️

**Winter relief dispatch with optimized blanket allocation and AWS Cedar authorization.**

Built as a new project during WeMakeDevs Winter Hacks (December 17–20, 2026).

![FrostLink dashboard with a generated allocation](docs/dashboard.png)

## Problem

A winter relief coordinator may have fewer donated blankets than requested by nearby shelters. A spreadsheet does not prioritize urgent requests, guarantee stock conservation, or prevent two volunteers from claiming the same route. FrostLink generates a feasible allocation and manages a delivery through a controlled state machine.

## Run locally

Requires Node.js 22+.

```bash
npm ci
npm test
npm start
```

Open http://127.0.0.1:4173. Start as Ananya (coordinator), generate an allocation, switch to Maya to claim a route, switch to Rohan to attempt a duplicate claim or unauthorized delivery, then switch back to Maya to complete delivery. To reset the local sample board, stop the server and delete the generated `state.json` file. It is ignored by Git.

## What works

- A min-cost maximum-flow planner uses directed residual edges to allocate as many blankets as possible, then maximize priority-weighted coverage, then minimize blanket-kilometers. The 8 km radius excludes unreachable routes in this demonstration.
- The fictional sample has 98 blankets and demand for 128. The planner serves all 71 priority-5 requests and allocates the remaining 27 to priority 3; 30 requests remain unmet. It exposes shortages rather than pretending every request is met.
- Deliveries transition from offered to claimed to delivered; an owner may release a claim. Allocation reserves inventory once and cannot be duplicated.
- AWS-origin open-source [Cedar](https://github.com/cedar-policy/cedar) is the actual policy decision point using `@cedar-policy/cedar-wasm` 4.16.0. The Node.js API passes server-owned role and resource status to Cedar before mutation. Denials and allows appear in the audit log. Policy failures fail closed.
- Revision checks prevent stale writes and, within the single local Node process, changes are synchronous after request parsing. JSON state is written atomically via rename.
- Accessible, responsive dispatch dashboard, route schematic, inventory, coverage and audit.

## Architecture

```mermaid
flowchart LR
  UI[Dashboard] --> API[Node HTTP API]
  API --> C[Cedar WASM policy decision]
  API --> M[Min-cost maximum-flow]
  API --> S[Atomic local JSON state]
  C --> P[policy.cedar]
```

## Why Cedar matters

Cedar is not merely a named AWS service or mock. The actual library evaluates `policy.cedar` on every plan/claim/release/deliver request; authorization is deny-by-default. The UI intentionally permits attempts that the backend denies, making policy enforcement demonstrable.

## Verification

Run `npm test` for automated tests of stock conservation, urgent coverage, residual rerouting, distance tradeoffs, empty networks, Cedar permissions, competing claims, stale revisions, persistence and invalid requests.

## Honest scope

This is a local prototype with fictional sample shelters, inventory, route distances and simulated identities; no live weather, maps, real-time transport or authentication provider is integrated. The identity selector exists solely for demonstration, so never expose this server to the internet without authentication, production-grade storage, multi-process concurrency controls and operational validation. It does not recommend medical decisions or real emergency routing. AWS Cedar executes locally and needs no AWS cloud account; no cloud deployment or AWS charges are claimed.

## AI and third-party credits

AI coding assistance: OpenAI ChatGPT was used extensively for ideation, code, tests, documentation and demo preparation. The project should be reviewed and understood by the entrant. Cedar WASM is a third-party open-source dependency from the Cedar project (Apache-2.0); see its license and notice in the installed package and upstream repository. Other project code is original to this hackathon prototype. No private information or real beneficiary records are included.

