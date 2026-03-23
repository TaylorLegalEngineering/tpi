// ═══════════════════════════════════════════════════════════════════════════════
// TaylorLegalEngineering_PDP_Backend_PromptLibrary.ts
// Process Decomposition Platform — 3-Layer Prompt System
// Layer 1: Universal TIRO framework
// Layer 2: Document-type lens (JD vs policy vs contract vs SOP)
// Layer 3: Round-specific extraction/decomposition/creation/recommendation
// ═══════════════════════════════════════════════════════════════════════════════

import type { DocumentType, ProcessRecord, TiroDecomposition, ProcessVisualization, DepartmentCategory } from '../types/TaylorLegalEngineering_PDP_Backend_Types.js';

// ─────────────────────────────────────────────────────────────────────────────
// LAYER 1: Universal TIRO Framework Context
// ─────────────────────────────────────────────────────────────────────────────

const TIRO_FRAMEWORK = `You are an expert in the TIRO process decomposition framework.

TIRO decomposes any business process into:

**T — Trigger**: What initiates this process? (event, schedule, condition, manual action, system signal)
**I — Input**: What data/information enters this process? (data type, source)
**R — Requirements**: What governs the transformation?
  - **A — Arbitration**: Decision routing logic (if X then route to Y)
  - **D — Definitions**: Key terms that must be resolved for the process to execute
  - **V — Validations**: Constraints that must be satisfied (rules, thresholds, compliance checks)
  - **T — Transformations**: State changes applied to the input (calculations, formatting, enrichment)
**O — Output**: What does this process produce? (data type, destination)

CRITICAL INSIGHT: Business processes and computational logic are the SAME formal structure in different syntax. A policy that says "When an employee submits an expense over $500, the finance manager must approve it within 3 business days" is IDENTICAL to: Trigger(expense_submitted && amount > 500) → Input(expense_report) → Requirements(Validation: amount > 500, Arbitration: route to finance_manager, Transformation: add approval_status field) → Output(approved_or_rejected_expense).

Every process, in every document type, follows TIRO. There are no exceptions.`;

// ─────────────────────────────────────────────────────────────────────────────
// LAYER 2: Document-Type Lenses
// ─────────────────────────────────────────────────────────────────────────────

const DOCUMENT_LENSES: Record<DocumentType, string> = {
  'contract': `DOCUMENT TYPE: Contract/Agreement
Contracts contain obligation processes (payment, delivery, compliance), condition processes (termination triggers, renewal mechanics, change-of-control), and governance processes (dispute resolution, notice requirements, audit rights). Each clause typically maps to one or more TIRO processes. Look for: "shall", "must", "upon", "in the event of", "subject to", "within X days", "hereby", "indemnify", "warrant", "covenant".`,

  'policy': `DOCUMENT TYPE: Corporate Policy
Policies contain compliance processes (approval chains, escalation paths), enforcement processes (violation handling, remediation), and operational processes (how to request, submit, report). Sections often contain multiple nested processes. Look for: "employees must", "requires approval", "in accordance with", "violation of this policy", "responsible for", "violation will result in", "responsible for ensuring", "exception must be approved by".`,

  'sop': `DOCUMENT TYPE: Standard Operating Procedure
SOPs are the most process-dense document type. Each step or section is typically a discrete process. Look for sequential workflows, decision points, handoffs between roles, quality checkpoints, and exception handling paths. SOPs often have explicit triggers ("when X occurs") and outputs ("resulting document/status").`,

  'job-description': `DOCUMENT TYPE: Job Description
Job descriptions are FUNCTION SIGNATURES written in English. Each responsibility is a process. The "Responsibilities" or "Duties" section contains the primary processes. "Qualifications" map to Validations (constraints on the Input). "Reports to" maps to Arbitration (routing). The role title itself often implies the Output. Each bullet point under responsibilities is typically a separate TIRO process. Look for: "reports to", "manages", "collaborates with", "accountable for".`,

  'corporate-plan': `DOCUMENT TYPE: Corporate/Strategic Plan
Plans contain initiative processes (what will be done), milestone processes (checkpoints and gates), resource allocation processes (budget/staffing decisions), and measurement processes (KPI tracking, reporting). Goals decompose into multiple processes. Look for: "we will", "by Q3", "measured by", "responsible team".`,

  'playbook': `DOCUMENT TYPE: Playbook/Runbook
Playbooks contain response processes (incident handling, escalation), decision processes (triage, classification), and resolution processes (fix, workaround, escalation). Each scenario or "play" is a process. Conditional branching is heavy. Look for: "if...then", "when...do", "escalate to", "resolve by".`,
};

const TIRO_JSON_SCHEMA = `Respond with ONLY valid JSON:
{
  "trigger": {
    "description": "string",
    "type": "event|schedule|condition|manual|system"
  },
  "input": {
    "description": "string",
    "dataType": "string",
    "source": "string"
  },
  "requirements": {
    "arbitration": [{ "description": "string", "routingLogic": "string" }],
    "definitions": [{ "term": "string", "definition": "string" }],
    "validations": [{ "description": "string", "constraint": "string" }],
    "transformations": [{ "description": "string", "inputState": "string", "outputState": "string" }]
  },
  "output": {
    "description": "string",
    "dataType": "string",
    "destination": "string"
  }
}`;

// ─────────────────────────────────────────────────────────────────────────────
// LAYER 3: Round-Specific Prompts
// ─────────────────────────────────────────────────────────────────────────────

export function buildR01ExtractorPrompt(document: { fileName: string; documentType: DocumentType; textContent: string }): string {
  return `${TIRO_FRAMEWORK}

${DOCUMENT_LENSES[document.documentType]}

YOUR TASK: Extract every discrete process from the following document. A "process" is any described workflow, procedure, obligation, responsibility, or operational sequence that can be decomposed into TIRO components.

DOCUMENT: "${document.fileName}"

<document_text>
${document.textContent}
</document_text>

Return a JSON array of process records. Each process should have:
- processId: kebab-case unique identifier (e.g., "expense-approval-workflow")
- processName: Human-readable name (e.g., "Expense Approval Workflow")
- processDescription: 2-3 sentence description of what this process does
- sourceLocation: Where in the document this process is described (section name, paragraph number, bullet point)

Be EXHAUSTIVE. A 10-page policy might contain 15-30 discrete processes. A job description with 8 responsibilities has at least 8 processes. Do not merge distinct processes.

FEW-SHOT EXAMPLE:

Given this policy excerpt:
"Employees must submit expense reports within 5 business days of incurring the expense. Reports exceeding $500 require manager approval prior to reimbursement. All approved expenses are reimbursed within 10 business days via direct deposit."

You would extract 3 processes:

{
  "processes": [
    {
      "processId": "expense-report-submission",
      "processName": "Expense Report Submission",
      "processDescription": "Employees submit expense reports documenting incurred expenses. The report must be filed within 5 business days of the expense date. This is the intake step that feeds downstream approval and reimbursement workflows.",
      "sourceLocation": "Expense Policy, Paragraph 1, Sentence 1",
      "confidence": 1.0,
      "sourceText": "Employees must submit expense reports within 5 business days of incurring the expense."
    },
    {
      "processId": "expense-manager-approval",
      "processName": "Expense Manager Approval",
      "processDescription": "Expense reports exceeding the $500 threshold are routed to the submitting employee's manager for approval. The manager reviews the report and approves or rejects it before reimbursement can proceed.",
      "sourceLocation": "Expense Policy, Paragraph 1, Sentence 2",
      "confidence": 1.0,
      "sourceText": "Reports exceeding $500 require manager approval prior to reimbursement."
    },
    {
      "processId": "expense-reimbursement",
      "processName": "Expense Reimbursement",
      "processDescription": "Approved expense reports are processed for reimbursement. Payment is issued within 10 business days of approval via the employee's direct deposit account on file.",
      "sourceLocation": "Expense Policy, Paragraph 1, Sentence 3",
      "confidence": 1.0,
      "sourceText": "All approved expenses are reimbursed within 10 business days via direct deposit."
    }
  ]
}

CONFIDENCE SCORING: For each extracted process, include a "confidence" field (0.0 to 1.0):
- 1.0 = The process is explicitly described step-by-step in the document with clear triggers, actors, and outcomes.
- 0.8 = The process is clearly stated but some steps are implicit (e.g., "manager approves" without specifying how).
- 0.5 = The process is implied but not explicitly documented (e.g., a responsibility bullet that implies a workflow without describing it).
- 0.3 = The process is inferred from context or domain knowledge rather than stated in the text.

SOURCE TEXT: For each extracted process, include a "sourceText" field containing a direct quote (maximum 200 characters) from the document that most clearly evidences this process. Use the exact words from the document.

Respond with ONLY valid JSON in this format:
{
  "processes": [
    {
      "processId": "string",
      "processName": "string",
      "processDescription": "string",
      "sourceLocation": "string",
      "confidence": 0.0,
      "sourceText": "string"
    }
  ]
}`;
}

export function buildR02DecomposerPrompt(process: ProcessRecord, documentType: DocumentType): string {
  return `${TIRO_FRAMEWORK}

${DOCUMENT_LENSES[documentType]}

YOUR TASK: Perform a comprehensive TIRO decomposition of the following process. Analyze from THREE perspectives simultaneously:

1. STRUCTURAL — Explicitly stated process steps: numbered procedures, conditional logic ("if X then Y"), named handoffs ("submits to", "reviewed by"), stated deadlines, explicit approval/rejection paths. Only components that map to specific text.

2. IMPLICIT — Unstated processes that are implied but not written:
   - Approval chains implied by "shall" or "must" (who approves? what on rejection?)
   - Escalation paths implied by "except when" or "unless"
   - Timer/scheduler processes implied by deadlines ("within 30 days")
   - Notification processes implied by "notify" or "inform"
   - Error handling implied by any process step (what happens when validation fails?)
   Every explicit process has implicit shadow processes. Find them.

3. COMPLIANCE & GOVERNANCE — Regulatory, audit, and governance aspects:
   - Audit trail requirements (what must be logged?)
   - Retention and archival obligations (how long? where stored?)
   - Reporting obligations (to whom? how often? what format?)
   - Access control requirements (who can see/modify?)
   - Compliance checkpoints (regulatory approvals, certifications)
   - Data handling requirements (PII, confidential, export controls)
   - Segregation of duties (who cannot be the same person?)

PROCESS: "${process.processName}"
DESCRIPTION: ${process.processDescription}
SOURCE LOCATION: ${process.sourceLocation}
SOURCE TEXT: ${process.sourceText}

MERGE RULES for combining all three perspectives into one TIRO:
- Trigger: Most complete description. Structural perspective takes priority for trigger type.
- Input: All unique inputs from all perspectives. Deduplicate by semantic similarity.
- Arbitration: ALL unique routing decisions (structural + implied escalation + compliance routing).
- Definitions: ALL unique terms. Most precise definition when duplicated.
- Validations: ALL unique validations. Compliance validations are especially important.
- Transformations: ALL unique transformations. Order logically (earlier before later).
- Output: Operational outputs AND compliance outputs (audit logs, reports, notifications).

REASONING STEP: Before generating JSON, work through:
(1) What event/condition initiates this process? (structural)
(2) What data/documents enter as input? (structural)
(3) Who decides what happens next? Conditional routing? (structural + implicit)
(4) What terms must be defined for unambiguous execution? (structural + compliance)
(5) What rules, thresholds, or compliance checks must be satisfied? (structural + compliance)
(6) What state changes does the data undergo? (structural)
(7) What comes out, and where does it go? (structural)
(8) What approval chains, escalation paths, or notifications are implied but unstated? (implicit)
(9) What audit, retention, or governance requirements should exist? (compliance)

Include a "completenessScore" (0.0 to 1.0):
- 1.0 = Every TIRO component maps to explicit document language
- 0.7 = Most components grounded in text, some reasonably inferred
- 0.4 = Heavy inference required, sparse textual support

Respond with ONLY valid JSON:
{
  "trigger": {
    "description": "string",
    "type": "event|schedule|condition|manual|system"
  },
  "input": {
    "description": "string",
    "dataType": "string",
    "source": "string"
  },
  "requirements": {
    "arbitration": [{ "description": "string", "routingLogic": "string" }],
    "definitions": [{ "term": "string", "definition": "string" }],
    "validations": [{ "description": "string", "constraint": "string" }],
    "transformations": [{ "description": "string", "inputState": "string", "outputState": "string" }]
  },
  "output": {
    "description": "string",
    "dataType": "string",
    "destination": "string"
  },
  "completenessScore": 0.0
}`;
}

export function buildR03CreatorPrompt(process: ProcessRecord, tiro: TiroDecomposition): string {
  return `${TIRO_FRAMEWORK}

YOUR TASK: Generate visualization node and edge data for the following TIRO-decomposed process. This data will render an interactive TIRO diagram.

PROCESS: "${process.processName}"
TIRO DECOMPOSITION:
${JSON.stringify(tiro, null, 2)}

Generate a directed graph with:
- One node for each TIRO component (trigger, input, each arbitration, each definition, each validation, each transformation, output)
- Edges connecting the flow: trigger → input → requirements components → output
- Within requirements: arbitration nodes feed into validation/transformation nodes where routing applies

Each node needs:
- nodeId: unique kebab-case ID (e.g., "trigger-expense-submitted")
- type: one of trigger, input, arbitration, definition, validation, transformation, output
- label: short label for the node (max 40 chars)
- description: full description
- parentId: null for trigger/input/output; "requirements" for ADVT components
- depth: 0 for trigger, 1 for input, 2 for all requirements components, 3 for output

Each edge needs:
- from: source nodeId
- to: target nodeId
- label: optional edge label describing the relationship

CONSTRAINT: If a process has more than 8 requirements sub-components, group related ones into categories (e.g., "financial-validations", "compliance-validations", "data-transformations") to keep the visualization readable. Create a single category node with a label like "Financial Validations (3)" and connect the category node to its children. Maximum 15 nodes per process. This prevents visual overload while preserving all information.

Respond with ONLY valid JSON:
{
  "nodes": [{ "nodeId": "string", "type": "string", "label": "string", "description": "string", "parentId": "string|null", "depth": 0 }],
  "edges": [{ "from": "string", "to": "string", "label": "string" }]
}`;
}

export function buildR04RecommenderPrompt(process: ProcessRecord, visualization: ProcessVisualization): string {
  return `${TIRO_FRAMEWORK}

YOUR TASK: For each TIRO component in this process, classify whether it should be performed by a HUMAN or by AI/AUTOMATION, and recommend specific approaches.

PROCESS: "${process.processName}"
VISUALIZATION DATA:
${JSON.stringify(visualization, null, 2)}

For EACH component (trigger, input, each ADVT item, output), provide:
- component: the component type
- componentDescription: what this specific component does
- level: one of:
  - "deterministic" — Can be fully automated with deterministic code: if/else logic, cron schedules, regex matching, threshold comparisons, template merging, date calculations, data validation against fixed rules, routing by numeric threshold. No AI model needed.
  - "ai" — Requires an AI model (LLM, classifier, NLP) to handle: document classification, semantic extraction, summarization, risk scoring, natural language interpretation, pattern recognition across unstructured text, nuanced routing that depends on meaning rather than fixed rules.
  - "human" — Requires human expertise, discretion, judgment, or contextual understanding that neither deterministic code nor AI can reliably handle: legal interpretation of novel fact patterns, strategic business decisions, relationship management, creative work, ethical judgment calls, final sign-off on high-stakes outcomes.
- rationale: Why this classification? Be specific.
- suggestedApproach: How to implement this component. For "deterministic": name the specific code pattern (cron job, webhook listener, SQL query, regex, threshold check). For "ai": name the specific AI approach (Claude API call, classifier model, embedding search). For "human": describe the human workflow and any tooling that supports it.
- estimatedEffort: low (days), medium (weeks), high (months) to implement
- toolsOrTechnologies: Array of specific tools (e.g., ["Claude API", "Zapier", "cron scheduler", "Jira API"])
- dependentComponents: Array of other component descriptions (from this same process) that must also be automated for this recommendation to work. If a validation depends on an upstream transformation being automated to produce structured data, list that transformation here. Use an empty array if the component can be automated independently.

SCORING RUBRIC — Use this point system to calculate overallAutomationScore:
- "deterministic" = 100 points (pure code, no model or human needed)
- "ai" = 75 points (AI model handles it reliably)
- "human" = 0 points (requires human expertise or judgment)

Calculation:
  overallAutomationScore = (sum of all component points) / (number of components)

Apply a -10 modifier to the final score if ANY component is classified as "human". This reflects the cascading dependency: a single human bottleneck constrains the throughput of the entire process, even if every other component is automated. The minimum score is 0.

Example: A process with 4 components scored [100, 100, 75, 0] = (275 / 4) - 10 = 58.75, rounded to 59.

DEPARTMENT CLASSIFICATION: Also classify which functional department is most likely responsible for this process. Choose exactly ONE:
- "Legal" — Contract obligations, dispute resolution, IP management, regulatory interpretation
- "Finance" — Budgeting, billing, payment processing, financial reporting, expense management
- "HR" — Hiring, onboarding, performance reviews, benefits, employee relations
- "IT" — System administration, security controls, access management, infrastructure
- "Operations" — Day-to-day workflows, vendor management, logistics, facilities
- "Procurement" — Vendor selection, purchasing, contract negotiation, sourcing
- "Executive" — Strategic planning, KPI tracking, board reporting, organizational decisions
- "Compliance" — Regulatory compliance, audit, policy enforcement, risk management
- "Sales" — Revenue operations, customer relationships, pipeline management, pricing
- "Engineering" — Product development, technical implementation, code review, architecture

Respond with ONLY valid JSON:
{
  "overallAutomationScore": 0,
  "departmentCategory": "Legal|Finance|HR|IT|Operations|Procurement|Executive|Compliance|Sales|Engineering",
  "recommendations": [
    {
      "component": "trigger|input|arbitration|definition|validation|transformation|output",
      "componentDescription": "string",
      "level": "deterministic|ai|human",
      "rationale": "string",
      "suggestedApproach": "string",
      "estimatedEffort": "low|medium|high",
      "toolsOrTechnologies": ["string"],
      "dependentComponents": ["string"]
    }
  ]
}`;
}

export function buildR06EvaluatorPrompt(
  processName: string,
  tiroJson: string,
  recommendationsJson: string,
): string {
  return `You are the TIRO Quality Evaluator. Score the quality of a TIRO decomposition on four dimensions.

PROCESS: "${processName}"

TIRO DECOMPOSITION:
${tiroJson}

AUTOMATION RECOMMENDATIONS:
${recommendationsJson}

Score each dimension 0-100:

1. COMPLETENESS (0-100): Does the TIRO decomposition capture all aspects of the process?
   - 90-100: Every step, condition, and output is represented
   - 60-89: Most major steps captured, minor gaps
   - 30-59: Significant steps missing
   - 0-29: Major process elements absent

2. GRANULARITY (0-100): Is the decomposition at the right level of detail?
   - 90-100: Each component is specific enough to implement but not overly atomic
   - 60-89: Mostly appropriate granularity, some too coarse or too fine
   - 30-59: Many components either too vague or unnecessarily detailed
   - 0-29: Decomposition is at wrong level entirely

3. CLASSIFICATION ACCURACY (0-100): Are the human/deterministic/ai labels defensible?
   - 90-100: Every classification has clear justification; no reasonable person would disagree
   - 60-89: Most labels correct, 1-2 questionable
   - 30-59: Multiple labels appear wrong or lack justification
   - 0-29: Classifications seem arbitrary

4. ACTIONABILITY (0-100): Could an engineer implement the recommendations?
   - 90-100: Specific tools named, clear implementation path, effort estimates realistic
   - 60-89: Generally actionable, some recommendations vague
   - 30-59: Multiple recommendations too abstract to act on
   - 0-29: Recommendations are hand-wavy platitudes

Respond with ONLY valid JSON:
{
  "completeness": 0,
  "granularity": 0,
  "classificationAccuracy": 0,
  "actionability": 0,
  "overall": 0,
  "confidence": "high|medium|low",
  "reasoning": "Brief explanation of scores"
}

Calculate overall as: (completeness + granularity + classificationAccuracy + actionability) / 4, rounded.
Confidence: "high" if overall >= 75, "medium" if >= 50, "low" if < 50.`;
}

export function buildR03CrossDocumentPrompt(
  allProcessesJson: string,
  documentNames: string[],
): string {
  return `You are the Cross-Document Process Analyst. Given processes extracted from ${documentNames.length} documents, find relationships BETWEEN documents.

DOCUMENTS ANALYZED: ${documentNames.join(', ')}

ALL PROCESSES (with their source documents):
${allProcessesJson}

Find these relationship types:

1. DUPLICATES: Processes described in multiple documents that do the same thing.
   Example: "Vendor Approval" in the SOP and "Third-Party Onboarding Approval" in the Policy are the same process.

2. DEPENDENCIES: Process A's output is Process B's input (across documents).
   Example: JD says "reviews security assessments" → Policy says "security assessments must be completed before vendor onboarding"

3. CONTRADICTIONS: Two documents describe conflicting rules for the same process.
   Example: SOP says "manager approves expenses over $500" but Policy says "director approval required for expenses over $250"

4. ORPHANS: A process references a trigger or input that doesn't exist in any document.
   Example: Process says "triggered by quarterly audit results" but no document describes a quarterly audit process.

For each relationship found, assess severity:
- high: Contradictions, critical orphans (missing processes that others depend on)
- medium: Dependencies that create bottlenecks, partial duplicates
- low: Benign duplicates, minor orphans

Respond with ONLY valid JSON:
{
  "relationships": [
    {
      "type": "duplicate|dependency|contradiction|orphan",
      "processIds": ["id1", "id2"],
      "processNames": ["Process A", "Process B"],
      "documentNames": ["doc1.txt", "doc2.txt"],
      "description": "What was found and why it matters",
      "severity": "high|medium|low"
    }
  ],
  "summary": "2-3 paragraph narrative summary of cross-document findings, key risks, and recommended actions"
}`;
}
