# TPI (TIRO Process Intelligence)

A 6-round multi-agent AI pipeline that decomposes any business document into its fundamental processes, maps each process to the TIRO pattern (Trigger, Input, Requirements, Output), classifies every component by automation potential, and generates a complete process intelligence report. Built with Claude Opus 4.6 and the Anthropic SDK.

**By [Taylor Legal Engineering](https://taylorlegalengineering.com)**, the first legal engineering certification and practice.

**Live Demo**: [taylorlegalengineering.com/tpi](https://taylorlegalengineering.com/tpi)

---

## What This Does

You upload business documents (contracts, policies, SOPs, job descriptions, corporate plans). The pipeline reads every document, extracts every discrete process, decomposes each process into TIRO primitives with source citations, cross-references processes across documents for duplicates and contradictions, generates interactive TIRO visualizations, classifies every component as deterministic (pure code), AI (model needed), or human (judgment required), and scores the quality of each decomposition.

A management consulting firm doing a process automation assessment across 5 business documents would charge $50,000 to $150,000 and take a team of 3 to 5 analysts 4 to 6 weeks. TPI produces the same deliverable in 89 minutes for ~$258 in API costs.

---

## Architecture

```
                         ┌─────────────────────┐
                         │   Upload Documents   │
                         │  (contracts, policies,│
                         │   SOPs, JDs, plans)   │
                         └──────────┬──────────┘
                                    │
         ═══════════════════════════╪═══════════════════════════
         ROUND 1: Extractor (1 call per document, parallel)
         ═══════════════════════════╪═══════════════════════════
                                    │
              ┌────────┬────────┬───┴───┬────────┐
              ▼        ▼        ▼       ▼        ▼
          [Doc 1]  [Doc 2]  [Doc 3] [Doc 4]  [Doc 5]
          Extract  Extract  Extract Extract  Extract
          processes processes processes processes processes
              │        │        │       │        │
              └────────┴────────┴───┬───┴────────┘
                                    │
         ═══════════════════════════╪═══════════════════════════
         ROUND 2: Decomposer (1 call per process, 10 concurrent)
         ═══════════════════════════╪═══════════════════════════
                                    │
         ┌──────┬──────┬──────┬─────┴────┬──────┬──────┐
         ▼      ▼      ▼      ▼          ▼      ▼      ▼
       [P1]  [P2]  [P3]  [P4] ...   [P174] [P175]
       TIRO  TIRO  TIRO  TIRO        TIRO   TIRO
         │      │      │      │          │      │
         └──────┴──────┴──────┴────┬─────┴──────┘
                                   │
         ═══════════════════════════╪═══════════════════════════
         ROUND 3: Cross-Document (1 sequential call)
         ═══════════════════════════╪═══════════════════════════
                                    │
                   ┌────────────────┴────────────────┐
                   │  Find duplicates, dependencies,  │
                   │  contradictions, and orphans     │
                   │  across all documents            │
                   └────────────────┬────────────────┘
                                    │
         ═══════════════════════════╪═══════════════════════════
         ROUND 4: Creator (1 call per process, 10 concurrent)
         ═══════════════════════════╪═══════════════════════════
                                    │
         ┌──────┬──────┬──────┬─────┴────┬──────┬──────┐
         ▼      ▼      ▼      ▼          ▼      ▼      ▼
       [P1]  [P2]  [P3]  [P4] ...   [P174] [P175]
       Viz   Viz   Viz   Viz         Viz    Viz
         │      │      │      │          │      │
         └──────┴──────┴──────┴────┬─────┴──────┘
                                   │
         ═══════════════════════════╪═══════════════════════════
         ROUND 5: Recommender (1 call per process, 10 concurrent)
         ═══════════════════════════╪═══════════════════════════
                                    │
         ┌──────┬──────┬──────┬─────┴────┬──────┬──────┐
         ▼      ▼      ▼      ▼          ▼      ▼      ▼
       [P1]  [P2]  [P3]  [P4] ...   [P174] [P175]
       Score Score Score Score       Score  Score
         │      │      │      │          │      │
         └──────┴──────┴──────┴────┬─────┴──────┘
                                   │
         ═══════════════════════════╪═══════════════════════════
         ROUND 6: Evaluator (1 call per process, 10 concurrent)
         ═══════════════════════════╪═══════════════════════════
                                    │
              ┌─────────────────────┴─────────────────────┐
              ▼                                           ▼
        [Quality Scores]                        [Executive Summary]
        Completeness, granularity,              Synthesis, roadmap,
        accuracy, actionability                 quick wins, next steps
```

**Round 1** fires one Claude call per uploaded document in parallel. Each call reads the full document and identifies every discrete process (the SOP alone yields 50+ processes; the JD yields 30+ processes mapped from individual responsibilities).

**Round 2** fires one Claude call per extracted process (10 concurrent). Each call decomposes a single process into its TIRO components: what triggers it, what goes in, what requirements govern the transformation (arbitration, definitions, validations, transformations), and what comes out.

**Round 3** is a single sequential call that receives all processes across all documents and identifies cross-document relationships: duplicates (same process described in two places), dependencies (process A requires output of process B), contradictions (two documents specify conflicting rules), and orphans (processes with no upstream trigger or downstream consumer).

**Round 4** fires one Claude call per decomposed process (10 concurrent). Each call generates structured visualization data (nodes and edges) for the interactive TIRO diagram.

**Round 5** fires one Claude call per process (10 concurrent). Each call classifies every TIRO component as deterministic, AI, or human, and generates specific automation recommendations with effort estimates, rationale, and suggested tools.

**Round 6** fires one Claude call per process (10 concurrent). Each call scores decomposition quality across four dimensions: completeness, granularity, classification accuracy, and actionability.

**Total Claude calls for the sample case**: ~706 (5 extractors + ~175 decomposers + 1 cross-doc + ~175 creators + ~175 recommenders + ~175 evaluators).

---

## The TIRO Pattern

Every business process follows the same universal structure:

| Component | What It Is | Example |
|-----------|-----------|---------|
| **T** (Trigger) | What initiates the process | Employee submits expense report |
| **I** (Input) | What the process consumes | Expense report with receipts |
| **R** (Requirements) | What governs the transformation | |
| -- **A** (Arbitration) | Decision routing and business rules | If amount > $500, route to VP |
| -- **D** (Definitions) | Domain terms and reference data | "Business day" means Monday through Friday |
| -- **V** (Validations) | Constraints, checks, quality gates | Receipt must be dated within 90 days |
| -- **T** (Transformations) | Data conversion, formatting, enrichment | Calculate per diem rates, apply tax |
| **O** (Output) | What the process produces | Approved/rejected expense with reimbursement amount |

TIRO is not a contract pattern. It is a universal process pattern. A policy that says "When an employee submits an expense over $500, the finance manager must approve it within 3 business days" is identical to: `Trigger(expense_submitted && amount > 500) -> Input(expense_report) -> Requirements(Validation: amount > 500, Arbitration: route to finance_manager) -> Output(approved_or_rejected_expense)`.

Contracts, policies, SOPs, job descriptions, and corporate plans all decompose into the same primitives. The only thing that changes is the document-type lens applied during decomposition.

---

## Sample Documents

The repo ships with 5 sample business documents covering different document types:

| Document | Type | Description |
|----------|------|-------------|
| **SaaS Agreement** | Contract | Master Software-as-a-Service Agreement between Apex Cloud Solutions and Meridian Healthcare Group. Covers onboarding, SLAs, data protection, payment, termination. |
| **Information Security Policy** | Policy | Meridian Healthcare Group's security policy. Data classification, access management, incident response, acceptable use, compliance enforcement. |
| **Vendor Onboarding SOP** | SOP | 7-step vendor onboarding procedure with risk tiering, due diligence workflows, approval chains, and ongoing monitoring. |
| **Legal Operations Manager JD** | Job Description | Legal ops role covering technology management, outside counsel management, budget, process design, analytics, and compliance support. |
| **Digital Transformation Plan** | Corporate Plan | Westfield Manufacturing's 3-year plan covering MES implementation, customer portal, data warehouse, demand forecasting, and workforce enablement. |

---

## Sample Run (Pre-Computed Demo)

The live demo at [taylorlegalengineering.com/tpi](https://taylorlegalengineering.com/tpi) uses pre-computed results from a full pipeline run against all 5 sample documents:

| Metric | Value |
|--------|-------|
| **Documents analyzed** | 5 |
| **Processes extracted** | 175 |
| **Overall automation score** | 57/100 |
| **Total input tokens** | 4.54M |
| **Total output tokens** | 2.53M |
| **Total cost** | ~$258 (Claude Opus 4.6) |
| **Duration** | 89 minutes |
| **Partial failures** | 0 |

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **AI** | Claude Opus 4.6 via `@anthropic-ai/sdk` (streaming, 128K output, 1M context) |
| **Backend** | TypeScript, Express, Node.js |
| **Frontend** | React 19, Vite |
| **Real-Time** | Server-Sent Events (SSE) for pipeline progress streaming |
| **Concurrency** | `parallelWithLimit` worker pool (10 concurrent Claude calls) |
| **File Parsing** | `pdf-parse` (PDF), `mammoth` (DOCX), raw UTF-8 (TXT, MD) |

---

## Project Structure

```
tpi/
├── backend/
│   ├── server/
│   │   ├── TaylorLegalEngineering_PDP_Backend_Server.ts   # Express server (port 3200)
│   │   └── demo-results.json                              # Pre-computed results for demo
│   ├── orchestration/
│   │   ├── backautocrat/
│   │   │   └── TaylorLegalEngineering_PDP_Backend_Backautocrat.ts  # 6-round pipeline orchestrator
│   │   └── diplomats/
│   │       ├── round-01-extractor/    # Process extraction from documents (parallel)
│   │       ├── round-02-decomposer/   # TIRO decomposition per process (10 concurrent)
│   │       ├── round-03-creator/      # Visualization data generation (10 concurrent)
│   │       ├── round-04-recommender/  # Automation classification + recommendations (10 concurrent)
│   │       ├── round-05-cross-doc/    # Cross-document relationship analysis (1 call)
│   │       └── round-06-evaluator/    # Decomposition quality scoring (10 concurrent)
│   ├── prompt-library/
│   │   └── TaylorLegalEngineering_PDP_Backend_PromptLibrary.ts  # 3-layer prompt system
│   ├── logger/
│   │   └── TaylorLegalEngineering_PDP_Backend_Logger.ts         # Colored terminal logging
│   └── types/
│       └── TaylorLegalEngineering_PDP_Backend_Types.ts          # Shared TypeScript interfaces
├── src/                                  # Frontend (Vite root)
│   ├── main/
│   │   └── TaylorLegalEngineering_PDP_Src_Main.tsx              # Entry point
│   ├── dashboard/
│   │   ├── lobby/
│   │   │   ├── pod/...Pod.tsx           # Master state machine (upload, processing, results)
│   │   │   └── pea/...Pea.tsx           # Lobby presentation + tab routing
│   │   └── sub-levels/
│   │       ├── upload/                  # Drag-and-drop file upload
│   │       │   ├── pod/...Pod.tsx
│   │       │   └── pea/...Pea.tsx
│   │       ├── pipeline-tracker/        # Real-time 6-round progress visualization
│   │       │   ├── pod/...Pod.tsx
│   │       │   └── pea/...Pea.tsx
│   │       ├── tiro-visualizer/         # Interactive TIRO diagrams per process
│   │       │   ├── pod/...Pod.tsx
│   │       │   └── pea/...Pea.tsx
│   │       ├── heatmap/                 # Automation heatmap (T/I/A/D/V/T*/O grid)
│   │       │   ├── pod/...Pod.tsx
│   │       │   └── pea/...Pea.tsx
│   │       └── report/                  # Executive summary + metrics + roadmap
│   │           ├── pod/...Pod.tsx
│   │           └── pea/...Pea.tsx
│   ├── types/
│   │   └── TaylorLegalEngineering_PDP_Src_Types.ts
│   ├── logger/
│   │   └── TaylorLegalEngineering_PDP_Src_Logger.ts
│   ├── public/
│   │   ├── demo-results.json            # Pre-computed results (175 processes)
│   │   └── sample-documents.json        # 5 sample business documents
│   ├── vite.config.ts
│   └── index.html
├── bank/                                # Sample document bank for testing
├── LICENSE                              # MIT
└── README.md
```

**Pod/Pea pattern**: Every component is split into a Pod (logic, state, data) and a Pea (presentation, markup, styles). Pods import Peas, never the reverse.

---

## Frontend Tabs

The results dashboard has 5 tabs:

**Input Documents**: View all uploaded documents with type badges (Contract, Policy, SOP, Job Description, Corporate Plan). Click any document to expand and read the full text.

**TIRO Visualizer**: Interactive sidebar listing all 175 processes grouped by department. Click any process to see its full TIRO decomposition: Trigger, Input, Requirements (Arbitration, Definitions, Validations, Transformations), and Output. Each component shows its automation level (deterministic/AI/human), effort estimate, rationale, suggested approach, and recommended tools.

**Automation Heatmap**: Color-coded grid where rows are processes and columns are TIRO components (T / I / A / D / V / T* / O). Green cells are deterministic (pure code), amber cells require AI (model needed), red cells require human judgment. Gives an instant visual answer to "what can we automate?"

**Process Map**: Cross-document insights from Round 3: duplicates (same process in two documents), dependencies (process A feeds process B), contradictions (conflicting rules across documents), and orphans (processes with no trigger or consumer). Each relationship shows severity, affected processes, and source documents.

**Executive Report**: AI-generated executive summary, overall automation score, per-round metrics (duration, tokens, cost), and a prioritized automation roadmap sorted by effort (low-effort quick wins first).

---

## Prompt Architecture

The prompt library uses a 3-layer composition system:

1. **Universal TIRO Framework**: Defines the TIRO pattern, explains the formal isomorphism between business processes and computational logic, and establishes decomposition methodology.

2. **Document-Type Lens**: Adapts extraction and decomposition strategy for the specific document type. A contract lens looks for "shall," "upon," "in the event of." A JD lens treats each responsibility bullet as a separate process. An SOP lens follows sequential steps and decision points.

3. **Round-Specific Instructions**: Targeted extraction, decomposition, visualization, recommendation, or evaluation instructions for the specific pipeline round.

Each Claude call receives a prompt assembled from all three layers plus the relevant process data. This means the same pipeline handles contracts, policies, SOPs, job descriptions, and corporate plans without any code changes.

### Supported Document Types

| Document Type | What TPI Extracts |
|---------------|-------------------|
| **Contracts** | Obligations, conditions, deadlines, approval workflows, termination mechanics |
| **Policies** | Compliance procedures, escalation paths, approval chains, enforcement processes |
| **SOPs** | Step-by-step workflows, decision trees, handoff points, quality checkpoints |
| **Job Descriptions** | Role responsibilities decomposed into automatable vs. judgment tasks |
| **Corporate Plans** | Strategic initiatives broken into executable process steps, milestones, KPIs |
| **Playbooks** | Conditional response workflows, routing logic, exception handling |

---

## Setup

### Prerequisites

- Node.js 20+
- An [Anthropic API key](https://console.anthropic.com/) with access to Claude Opus 4.6

### Install

```bash
# Clone
git clone https://github.com/TaylorLegalEngineering/tpi.git
cd tpi

# Backend
cd backend
npm install
echo "ANTHROPIC_API_KEY=your-key-here" > .env

# Frontend
cd ../src
npm install
```

### Run

Open two terminals:

```bash
# Terminal 1: Backend (port 3200)
cd backend
npm run dev

# Terminal 2: Frontend (port 4200)
cd src
npm run dev
```

Open `http://localhost:4200/tpi/`. The frontend proxies `/api/*` requests to the backend.

### Run the Demo (Pre-Computed Results)

1. Open the dashboard
2. Click **Load Sample Documents** to load the 5 sample documents with pre-computed results
3. Explore the 5 tabs: Input Documents, TIRO Visualizer, Automation Heatmap, Process Map, Executive Report
4. No API key required for the demo (results are pre-computed)

### Run the Full Pipeline (Your Own Documents)

1. Add your `ANTHROPIC_API_KEY` to `backend/.env`
2. Open the dashboard and drag-drop your own files (PDF, DOCX, TXT, MD supported)
3. Watch the 6-round pipeline execute in the pipeline tracker (expect 20 to 90+ minutes depending on document count and complexity)
4. View results across all 5 tabs

---

## API Endpoints

| Method | Route | Description |
|--------|-------|-------------|
| `POST` | `/api/analyze` | Upload documents (multipart/form-data, max 20 files, 50 MB each). Returns `analysisId`. |
| `GET` | `/api/analyze/:id/stream` | SSE progress stream. Emits round-by-round progress events, then a `complete` event. |
| `GET` | `/api/analyze/:id/results` | Fetch completed `AnalysisResult` after pipeline finishes. |
| `GET` | `/api/samples` | List available sample documents (type, fileName, sizeBytes). |
| `GET` | `/api/samples/:type` | Download a specific sample document as plain text. |
| `GET` | `/api/health` | Health check. |

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `ANTHROPIC_API_KEY` | Yes (for live analysis) | Anthropic API key with Claude Opus 4.6 access |

---

## How It Works

### Process Extraction (Round 1)

The extractor reads each document through its document-type lens and identifies every discrete process. A single SOP can yield 50+ processes because each step, sub-step, and exception path constitutes a separate process. A job description yields one process per responsibility bullet. Contracts yield processes from obligations, conditions, deadlines, and approval mechanics.

### TIRO Decomposition (Round 2)

Each extracted process gets decomposed into its TIRO primitives:

- **Trigger**: The event, condition, or schedule that initiates the process
- **Input**: The data, documents, or approvals the process consumes
- **Requirements (ADVT)**:
  - **Arbitration**: Decision routing logic (if X, then route to Y)
  - **Definitions**: Domain terms that must be resolved for execution
  - **Validations**: Constraints and quality gates that must be satisfied
  - **Transformations**: State changes applied to the input
- **Output**: The deliverable, notification, or state change the process produces

### Cross-Document Analysis (Round 3)

When multiple documents are uploaded, Round 3 identifies relationships that are invisible when analyzing documents in isolation:

- **Duplicates**: The same process described in two places (e.g., the policy and the SOP both define an incident reporting workflow)
- **Dependencies**: Process A in one document requires the output of Process B in another
- **Contradictions**: Two documents specify conflicting rules for the same process
- **Orphans**: Processes with no upstream trigger or downstream consumer

### Automation Classification (Round 5)

Each TIRO component is classified into one of three levels:

| Level | Color | Meaning | Example |
|-------|-------|---------|---------|
| **Deterministic** | Green | Can be fully automated with code | Date calculations, format conversions, threshold checks |
| **AI** | Amber | Requires a language model or ML | Document classification, risk assessment, content generation |
| **Human** | Red | Requires human judgment | Strategic decisions, relationship management, legal interpretation |

Each classification includes a rationale, suggested implementation approach, effort estimate (low/medium/high), and recommended tools or technologies.

### Quality Evaluation (Round 6)

Each decomposition is scored on four dimensions (each 0 to 25, totaling 100):

| Dimension | What It Measures |
|-----------|-----------------|
| **Completeness** | Are all TIRO components identified? Any missing triggers, inputs, or outputs? |
| **Granularity** | Is the decomposition at the right level of detail? Neither too coarse nor too fine? |
| **Classification Accuracy** | Are the deterministic/AI/human labels correct? |
| **Actionability** | Could an engineer build from these recommendations? |

---

## Cost

The pipeline tracks token usage and cost for every Claude call across all 6 rounds:

| Metric | Value |
|--------|-------|
| **Opus 4.6 input** | $15 / million tokens |
| **Opus 4.6 output** | $75 / million tokens |
| **Sample case total** | ~$258 |
| **Consulting equivalent** | $50,000 to $150,000 |

Cost scales with document count and process density. A single document with 20 processes runs ~83 calls for roughly $15 to $30. Five complex documents with 175 total processes run ~706 calls for roughly $250 to $300.

---

## Background

TPI generalizes the TIRO pattern from [BitsBound](https://bitsbound.com) (a multi-agent AI contract automation platform, finalist at PACT TopPitch / Comcast LIFT Labs) into a universal process intelligence tool. BitsBound proved that TIRO works for contracts. TPI proves it works for everything: policies, SOPs, job descriptions, corporate plans, playbooks.

The insight is that TIRO is not a legal pattern. It is a universal process pattern. Every business process, in every document, in every industry, follows the same structure: something triggers it, something goes in, requirements govern the transformation, and something comes out. The only thing that changes between a vendor onboarding SOP and a SaaS agreement is the vocabulary. The formal structure is identical.

A well-designed multi-agent pipeline around a frontier model produces process intelligence that would take a consulting team weeks to replicate. Not because the model is smarter than an analyst, but because 706 specialized Claude calls (each with document-type-specific prompts and structured extraction targets) systematically cover ground that a single prompt or a single analyst would miss.

This is what [Legal Engineering](https://taylorlegalengineering.com) is: the discipline of designing, building, and deploying AI-powered workflows using multi-agent architectures. TPI is the proof that the methodology generalizes beyond legal.

---

## License

MIT. See [LICENSE](./LICENSE).

Built by [Taylor Legal Engineering](https://taylorlegalengineering.com).
