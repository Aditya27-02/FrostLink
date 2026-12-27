<div align="center">

# ❄️ FrostLink

### Warmth, where it matters.

**Priority-aware winter relief allocation · Accountable volunteer dispatch · Cedar authorization**

Built for **WeMakeDevs AWS Winter Hacks · December 2026**

[![FrostLink CI](https://github.com/Aditya27-02/FrostLink/actions/workflows/ci.yml/badge.svg)](https://github.com/Aditya27-02/FrostLink/actions/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)
![Cedar](https://img.shields.io/badge/Cedar-WASM%204.16.0-0F766E)
![JavaScript](https://img.shields.io/badge/JavaScript-ES2022-F7DF1E?logo=javascript&logoColor=black)

[Overview](#overview) · [How it works](#how-it-works) · [Architecture](#architecture) · [Quick start](#quick-start) · [Testing](#testing)

</div>

![FrostLink dispatch dashboard showing shelter coverage, relief routes and delivery operations](docs/dashboard.png)

## Overview

Winter relief coordinators often have to distribute limited supplies across shelters with different needs and urgency levels. Manual allocation can overlook urgent requests, allocate stock twice or leave volunteers uncertain about who is responsible for a delivery.

**FrostLink** turns donated blankets, shelter requests and available routes into a feasible, prioritized delivery plan. It then manages each delivery through a controlled workflow, with policy enforcement and an audit trail.

| Capability | What FrostLink does |
| :--- | :--- |
| Supply allocation | Distributes available blankets without exceeding depot stocks or shelter requests. |
| Priority-aware optimization | Maximizes feasible deliveries, then priority-weighted coverage, then minimizes blanket-kilometers. |
| Dispatch management | Lets volunteers claim, release and complete assigned deliveries. |
| Authorization | Evaluates real Cedar policies before every plan or delivery mutation. |
| Accountability | Records allowed and denied policy decisions, shipment ownership and board revisions. |
| Operational dashboard | Displays inventory, shelter coverage, a network schematic and the delivery queue. |

## How it works

```mermaid
flowchart LR
    A[Collection points] --> P[Allocation engine]
    B[Shelter requests] --> P
    C[Available routes] --> P
    P --> D[Delivery offers]
    D --> E[Volunteer claims]
    E --> F[Delivered]
    E -->|Release| D
```

### A sample relief operation

The included fictional dataset contains three collection points and four shelters. With **98 blankets available against 128 requested**, the engine makes the shortage visible rather than claiming every request can be satisfied.

| Shelter | Priority | Requested | Allocated | Unmet |
| :--- | :---: | ---: | ---: | ---: |
| Night Haven | 5 | 38 | 38 | 0 |
| Seva Night Shelter | 5 | 33 | 33 | 0 |
| Community Rest Centre | 3 | 28 | 27 | 1 |
| Station Outreach | 2 | 29 | 0 | 29 |
| **Total** | | **128** | **98** | **30** |

The sample plan covers **100% of priority-5 demand** and approximately **76.6% of overall demand**. These are demonstration results, not real-world relief outcomes.

### Allocation algorithm

The core engine implements **min-cost maximum-flow** using successive shortest augmenting paths and residual edges.

Use distinct IDs within each location list. Counts and priority weights must be nonnegative safe integers. The radius must be a finite, nonnegative number in kilometers. Invalid inputs or unsafe cost scales raise an error. Missing route records and routes with unknown endpoints, invalid distances or distances outside the radius are ignored. Distance costs are rounded to the nearest tenth of a kilometer per route.

1. Model collection points, shelters, and feasible routes as a directed flow network.
2. Use depot stock and shelter need as capacity constraints.
3. Exclude routes outside the demonstration's 8 km radius.
4. Maximize flow while using weighted costs to prefer urgent shelters and minimize distance among equivalent priority outcomes.
5. Return assignments, total allocated blankets, unmet requests and blanket-kilometers.

Residual edges allow the planner to revise earlier assignments when another distribution would serve more demand. The algorithm is deterministic for the supplied network and is not an AI prediction model.

## Architecture

```mermaid
flowchart TD
    UI[Browser dashboard] --> API[Node.js HTTP API]
    API --> AUTH[Cedar authorization]
    AUTH --> POLICY[policy.cedar]
    API --> ENGINE[Min-cost maximum-flow engine]
    API --> STATE[Local JSON state]
    STATE --> AUDIT[Audit history and revision]
```

| Layer | Technology |
| :--- | :--- |
| Frontend | Responsive HTML, CSS and JavaScript |
| Backend | Node.js native HTTP server |
| Optimization | JavaScript graph and residual-network algorithm |
| Authorization | AWS-origin open-source Cedar via `@cedar-policy/cedar-wasm` 4.16.0 |
| Persistence | Local JSON state, replaced atomically using file rename |
| Testing | Node.js built-in test runner and GitHub Actions (Node.js 22 and 24) |

### Why Cedar matters

FrostLink uses the actual Cedar WASM policy engine, not a simulated permission check. It evaluates [policy.cedar](policy.cedar) using server-owned role, delivery status and assignment information before changes are applied.

| Action | Coordinator | Volunteer |
| :--- | :---: | :--- |
| Generate allocation | Allowed | Denied |
| Claim offered delivery | Denied | Allowed |
| Release claimed delivery | Denied | Assignee only |
| Mark claimed delivery delivered | Denied | Assignee only |
| Modify delivered shipment | Denied | Denied |

Authorization is deny-by-default and policy evaluation failures fail closed. Revision checks reject stale mutations; within the single local server process, competing claims cannot both succeed. The board permits only one existing delivery plan to avoid duplicate reservations.

## Quick start

**Prerequisite:** Node.js 22 or newer.

```bash
git clone https://github.com/Aditya27-02/FrostLink.git
cd FrostLink
npm ci
npm test
npm start
```

Open **[http://127.0.0.1:4173](http://127.0.0.1:4173)**.

No AWS account, API keys or paid cloud services are required for the local prototype.

### Try the demo

1. Select **Ananya (Coordinator)** and generate the allocation.
2. Inspect the coverage, shortage, inventory and delivery queue.
3. Switch to **Maya (Volunteer)** and claim an offered delivery.
4. Switch to **Rohan (Volunteer)** and attempt to claim or complete Maya's delivery; observe Cedar's denial.
5. Return to Maya and complete the delivery. Inspect the policy and audit panel to see the resulting decisions.

To reset the sample, stop the server, remove the generated `state.json` file and restart. This deletes local demo progress; the file is ignored by Git.

## API reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| GET | `/api/state` | Read the current board, actors, deliveries and audit history. |
| GET | `/api/policy` | Read the active Cedar policy and engine version. |
| POST | `/api/plan` | Generate a plan as the coordinator. |
| POST | `/api/transition` | Claim, release or deliver an existing shipment. |

State-changing requests include a demo actor and the current board revision. Delivery transitions additionally specify a delivery ID and action. Read the latest revision from `/api/state` and send it as a JSON integer, for example `"revision": 0`. For an authorized action, a missing revision, a string such as `"0"`, or a revision that differs from the current one returns `409` without changing the board. Duplicate plan creation also returns `409`. Cedar checks permissions first, so a denied action returns `403` even if the revision is stale.

Read endpoints also support `HEAD`. A known endpoint with an unsupported method returns `405` and an `Allow` header. An unknown path returns `404`.

Send a UTF-8 JSON body of at most 16,000 bytes. Malformed JSON or UTF-8 returns `400`, and oversized requests return `413`. A successful mutation, a policy denial, or a revision conflict includes a complete board snapshot in `state`. After a conflict, inspect that snapshot before deciding whether to retry. The audit panel retains the latest 50 decisions.

## Testing

```bash
npm test
```

The automated tests cover:

- Stock conservation, demand limits, priority coverage and distance constraints.
- Residual rerouting and disconnected networks.
- Real Cedar authorization, shipment ownership and terminal delivery states.
- Competing claims, duplicate plans, stale revisions and allow/deny auditing.
- Release, reassignment, persistence and malformed requests.

GitHub Actions runs the test suite on Node.js 22 and 24.

## Repository structure

```text
FrostLink/
├── public/index.html      # Dispatch dashboard
├── engine.js              # Min-cost maximum-flow planner
├── auth.js                # Cedar WASM integration
├── policy.cedar           # Authorization rules
├── server.js              # HTTP API and state transitions
├── data.js                # Fictional demo dataset and identities
├── test/                  # Algorithm, authorization and API tests
├── docs/dashboard.png     # Dashboard screenshot
└── .github/workflows/     # Continuous integration
```

## Scope and future work

FrostLink is a working **local hackathon prototype**, not a production emergency response system. It uses fictional shelters, simulated identities and route distances. It does not currently integrate live weather, mapping, transport feeds, real authentication or AWS cloud infrastructure.

The identity selector is for demonstration only; do not expose the server to the internet without real authentication, production-grade storage, multi-process concurrency controls and operational validation. The local audit history is bounded, not a durable compliance log, and the route schematic is not a navigation system.

Potential next steps include authenticated coordinator and volunteer accounts, database-backed inventory and transactions, verified shelter requests, validated routing and secure deployment. These are future improvements, not existing features.

## Credits

- **Event:** WeMakeDevs AWS Winter Hacks (December 17–20, 2026).
- **Team:** Solo.exe.
- **AI assistance:** OpenAI ChatGPT was used extensively for ideation, code, tests, documentation and demo preparation. The entrant should review and understand the project.
- **Third-party dependency:** [Cedar](https://github.com/cedar-policy/cedar) (Apache-2.0; see the upstream repository and installed package for license and notice). Other project code is original to this hackathon prototype.

No private information or real beneficiary records are included.

---

<p align="center"><strong>FrostLink — Warmth, where it matters.</strong></p>
