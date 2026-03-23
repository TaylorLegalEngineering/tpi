// ═══════════════════════════════════════════════════════════════════════════════
// TaylorLegalEngineering_PDP_Backend_Types.ts
// TIRO Process Intelligence — Shared Type Definitions
//
// TPI ingests business documents, extracts discrete processes, decomposes
// each process into TIRO structures (Trigger → Input → Requirements → Output),
// generates interactive visualizations, and produces automation recommendations
// with a prioritized implementation roadmap.
//
// Pipeline rounds:
//   R01 Extractor    — Identifies discrete processes within each uploaded document
//   R02 Decomposer   — Comprehensive single-call TIRO decomposition per process
//   R03 Creator      — Builds visualization graphs (nodes + edges) per process
//   R04 Recommender  — Scores automation potential, assigns department categories
//   R05 Evaluator    — Quality-scores each TIRO decomposition (4 dimensions)
//   R06 Cross-Doc    — Discovers relationships across documents
// ═══════════════════════════════════════════════════════════════════════════════

// ─────────────────────────────────────────────────────────────────────────────
// ERROR HANDLING — Structured error reporting for partial and full failures
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Granular error detail for tracking individual failures within a pipeline run.
 * Attached to `AnalysisResult.errorDetails` when status is `'partial'` or `'error'`.
 * Each entry pinpoints the round, the failing item, and whether the operation
 * can be retried without re-running the entire pipeline.
 */
export interface ErrorDetail {
  /** Machine-readable error code (e.g., 'EXTRACTION_TIMEOUT', 'DECOMPOSITION_PARSE_FAILURE'). */
  errorCode: string;
  /** Human-readable description of what went wrong. */
  errorMessage: string;
  /** The pipeline round (1-6) where the failure occurred. */
  round: 1 | 2 | 3 | 4 | 5 | 6;
  /** The documentId or processId of the item that failed, depending on the round. */
  failedItemId: string;
  /** Whether this failure is transient (e.g., timeout, rate limit) and can be retried. */
  retryable: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// DOCUMENT TYPES — What users upload
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The category of business document being analyzed. Determines the extraction
 * heuristics and prompt framing used by the R01 Extractor diplomat.
 */
export type DocumentType = 'contract' | 'policy' | 'sop' | 'job-description' | 'corporate-plan' | 'playbook';

/**
 * Functional department most likely responsible for a process.
 * Used by R04 Recommender to group processes into hierarchical categories
 * so users see "Finance (8 processes)" instead of a flat list of 90 TIROs.
 */
export type DepartmentCategory =
  | 'Legal'
  | 'Finance'
  | 'HR'
  | 'IT'
  | 'Operations'
  | 'Procurement'
  | 'Executive'
  | 'Compliance'
  | 'Sales'
  | 'Engineering';

/**
 * A document uploaded by the user for process decomposition analysis.
 * The `textContent` field holds the full extracted plaintext (from PDF, DOCX,
 * or raw text input) and serves as the primary input to the R01 Extractor.
 */
export interface UploadedDocument {
  /** Unique identifier for this document (UUID v4). */
  documentId: string;
  /** Original file name as provided by the user (e.g., 'vendor-onboarding-sop.pdf'). */
  fileName: string;
  /** Category of document, used to tune extraction prompts. */
  documentType: DocumentType;
  /** Full plaintext content extracted from the uploaded file. */
  textContent: string;
  /** ISO 8601 timestamp of when the document was uploaded. */
  uploadedAt: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// ROUND 1: EXTRACTOR — Discrete processes found in each document
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A single discrete process identified within a document by the R01 Extractor.
 * Each record is a self-contained unit of work that can be independently
 * decomposed, visualized, and evaluated for automation potential in later rounds.
 */
export interface ProcessRecord {
  /** Unique identifier for this process (UUID v4). Used as the primary key across all rounds. */
  processId: string;
  /** The document this process was extracted from. Foreign key to `UploadedDocument.documentId`. */
  documentId: string;
  /** Short, descriptive name for the process (e.g., 'Vendor Risk Assessment Review'). */
  processName: string;
  /** Detailed description of what the process does, its purpose, and its scope. */
  processDescription: string;
  /** Where in the document this process was found (e.g., 'Section 4.2', 'Page 7, Paragraph 3'). */
  sourceLocation: string;
  /** Verbatim quote from the document that evidences this process exists. Enables auditability. */
  sourceText: string;
  /** The document type, denormalized from the parent document for downstream convenience. */
  documentType: DocumentType;
  /** Model confidence that this is a real, discrete process (0 = no confidence, 1 = certain). */
  confidence: number;
}

/**
 * Output of the R01 Extractor for a single document. Contains all discrete
 * processes identified within the document along with token usage metrics.
 */
export interface R01ExtractionResult {
  /** Opaque trace identifier for correlating this result across pipeline rounds. */
  traceId: string;
  /** The document that was analyzed. Foreign key to `UploadedDocument.documentId`. */
  documentId: string;
  /** Original file name, denormalized for logging and display. */
  fileName: string;
  /** Category of the analyzed document. */
  documentType: DocumentType;
  /** All discrete processes extracted from this document. */
  processes: ProcessRecord[];
  /** Token consumption for the Extractor API call(s) that produced this result. */
  tokensUsed: { input: number; output: number };
}

// ─────────────────────────────────────────────────────────────────────────────
// ROUND 2: DECOMPOSER — TIRO structural decomposition per process
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The degree to which a TIRO component can be automated.
 * Used by the R04 Recommender to score each component and by the heatmap
 * to give users a visual overview of automation potential across processes.
 */
export type AutomationLevel = 'human' | 'deterministic' | 'ai';

/**
 * The event, schedule, or condition that initiates the process.
 * In TIRO, the Trigger is always the first element: nothing happens until the trigger fires.
 */
export interface TiroTrigger {
  /** What causes this process to start (e.g., 'New vendor submits onboarding form'). */
  description: string;
  /** Classification of the trigger mechanism. */
  type: 'event' | 'schedule' | 'condition' | 'manual' | 'system';
}

/**
 * The data or artifacts consumed by the process at initiation.
 * Inputs are distinct from triggers: the trigger says "start now," the input says "here's what to work with."
 */
export interface TiroInput {
  /** What data or artifact is consumed (e.g., 'Signed vendor agreement PDF'). */
  description: string;
  /** The format or shape of the input (e.g., 'PDF document', 'JSON payload', 'email'). */
  dataType: string;
  /** Where the input originates (e.g., 'Vendor portal upload', 'ERP system API'). */
  source: string;
}

/**
 * A routing or branching decision within the process requirements.
 * Arbitration rules determine which path the process takes when multiple
 * outcomes are possible (e.g., 'If contract value > $50K, route to senior counsel').
 */
export interface TiroArbitration {
  /** What decision is being made at this branching point. */
  description: string;
  /** The logic or criteria that determines which branch is taken. */
  routingLogic: string;
}

/**
 * A domain-specific term that must be understood for the process to execute correctly.
 * Definitions ensure all participants (human or AI) share a common vocabulary.
 */
export interface TiroDefinition {
  /** The term being defined (e.g., 'Material Adverse Change'). */
  term: string;
  /** The precise definition as used within this process context. */
  definition: string;
}

/**
 * A constraint or rule that data must satisfy before the process can proceed.
 * Validations are guardrails: they prevent bad data from propagating downstream.
 */
export interface TiroValidation {
  /** What is being validated (e.g., 'All required signatures are present'). */
  description: string;
  /** The specific rule or constraint being enforced (e.g., 'signatureCount >= requiredSignatures'). */
  constraint: string;
}

/**
 * A data mutation performed by the process, converting input state to output state.
 * Transformations are the core "work" of the process: they change the shape, format,
 * or substance of data.
 */
export interface TiroTransformation {
  /** What transformation is performed (e.g., 'Extract key terms from contract text'). */
  description: string;
  /** The state of the data before this transformation. */
  inputState: string;
  /** The state of the data after this transformation. */
  outputState: string;
}

/**
 * The data or artifact produced by the process upon completion.
 * Outputs are what downstream consumers (other processes, humans, systems) receive.
 */
export interface TiroOutput {
  /** What is produced (e.g., 'Executed contract with metadata record'). */
  description: string;
  /** The format or shape of the output (e.g., 'PDF + JSON metadata', 'email notification'). */
  dataType: string;
  /** Where the output is delivered (e.g., 'Contract management system', 'stakeholder inbox'). */
  destination: string;
}

/**
 * The Requirements block of the TIRO pattern. Contains all Arbitration, Definition,
 * Validation, and Transformation rules that govern how Input becomes Output.
 * This is the "logic layer" of the process, analogous to the body of a function.
 */
export interface TiroRequirements {
  /** Routing and branching decisions within the process. */
  arbitration: TiroArbitration[];
  /** Domain-specific terms required for correct execution. */
  definitions: TiroDefinition[];
  /** Constraints that data must satisfy at each stage. */
  validations: TiroValidation[];
  /** Data mutations that convert input state to output state. */
  transformations: TiroTransformation[];
}

/**
 * Complete TIRO decomposition of a single process.
 * Maps directly to the TLE foundational pattern: Trigger → Input → Requirements{A,D,V,T} → Output.
 */
export interface TiroDecomposition {
  /** The event or condition that initiates this process. */
  trigger: TiroTrigger;
  /** The data or artifacts consumed at initiation. */
  input: TiroInput;
  /** The arbitration, definition, validation, and transformation rules. */
  requirements: TiroRequirements;
  /** The data or artifacts produced upon completion. */
  output: TiroOutput;
}

/**
 * Output of the R02 Decomposer for a single process. Contains the full TIRO
 * structural decomposition and a completeness score indicating how thoroughly
 * the source document supported the decomposition.
 */
export interface R02DecompositionResult {
  /** Opaque trace identifier for correlating this result across pipeline rounds. */
  traceId: string;
  /** The process that was decomposed. Foreign key to `ProcessRecord.processId`. */
  processId: string;
  /** Process name, denormalized for logging and display. */
  processName: string;
  /** The source document. Foreign key to `UploadedDocument.documentId`. */
  documentId: string;
  /** Full TIRO structural decomposition of this process. */
  tiro: TiroDecomposition;
  /**
   * How completely the source document supported the TIRO decomposition
   * (0 = heavily inferred with minimal textual evidence, 1 = every TIRO
   * component maps directly to explicit document language).
   */
  completenessScore: number;
  /** Token consumption for the Decomposer API call(s) that produced this result. */
  tokensUsed: { input: number; output: number };
}

// ─────────────────────────────────────────────────────────────────────────────
// ROUND 3: CREATOR — Visualization data structures per process
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A single node in the process visualization graph. Each node corresponds to
 * one TIRO component (trigger, input, requirement sub-type, or output) and
 * carries enough metadata for the frontend to render labeled, hierarchical diagrams.
 */
export interface VisualizationNode {
  /** Unique identifier for this node within the visualization (e.g., 'node-trigger-001'). */
  nodeId: string;
  /** Which TIRO component this node represents. Determines icon, color, and layout position. */
  type: 'trigger' | 'input' | 'arbitration' | 'definition' | 'validation' | 'transformation' | 'output';
  /** Short display label shown on the node in the diagram. */
  label: string;
  /** Detailed description shown on hover or in the side panel. */
  description: string;
  /** Parent node ID for hierarchical layouts, or null for root nodes. */
  parentId: string | null;
  /** Nesting depth in the hierarchy (0 = root). Used for layout spacing. */
  depth: number;
}

/**
 * A directed edge connecting two nodes in the process visualization graph.
 * Edges represent the flow of data, control, or dependency between TIRO components.
 */
export interface VisualizationEdge {
  /** The source node ID (where the edge originates). */
  from: string;
  /** The target node ID (where the edge terminates). */
  to: string;
  /** Optional label displayed on the edge (e.g., 'if approved', 'on failure'). */
  label?: string;
  /** The semantic meaning of this edge. Determines visual style (e.g., solid, dashed, dotted). */
  type: 'data-flow' | 'control-flow' | 'dependency';
}

/**
 * Complete visualization graph for a single process. Combines the TIRO decomposition
 * with a node-edge graph suitable for rendering with D3, React Flow, or similar libraries.
 */
export interface ProcessVisualization {
  /** The process being visualized. Foreign key to `ProcessRecord.processId`. */
  processId: string;
  /** Process name, denormalized for display in the visualization title. */
  processName: string;
  /** The source document. Foreign key to `UploadedDocument.documentId`. */
  documentId: string;
  /** All nodes in the visualization graph. */
  nodes: VisualizationNode[];
  /** All directed edges connecting the nodes. */
  edges: VisualizationEdge[];
  /** The underlying TIRO decomposition that this visualization represents. */
  tiro: TiroDecomposition;
}

/**
 * Output of the R03 Creator for a single process. Contains the complete
 * visualization graph ready for frontend rendering.
 */
export interface R03CreatorResult {
  /** Opaque trace identifier for correlating this result across pipeline rounds. */
  traceId: string;
  /** The process that was visualized. Foreign key to `ProcessRecord.processId`. */
  processId: string;
  /** Process name, denormalized for logging and display. */
  processName: string;
  /** The complete visualization graph for this process. */
  visualization: ProcessVisualization;
  /** Token consumption for the Creator API call(s) that produced this result. */
  tokensUsed: { input: number; output: number };
}

// ─────────────────────────────────────────────────────────────────────────────
// ROUND 4: RECOMMENDER — Automation intelligence per TIRO component
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Automation recommendation for a single TIRO component within a process.
 * The R04 Recommender evaluates each component independently, producing a
 * granular view of what can be automated, what requires human oversight, and
 * which technologies are best suited for each component.
 */
export interface ComponentRecommendation {
  /** Which TIRO component this recommendation applies to. */
  component: 'trigger' | 'input' | 'arbitration' | 'definition' | 'validation' | 'transformation' | 'output';
  /** Description of the specific component instance being evaluated. */
  componentDescription: string;
  /** How automatable this component is. */
  level: AutomationLevel;
  /** Why this automation level was assigned (evidence-based justification). */
  rationale: string;
  /** Concrete implementation approach (e.g., 'Webhook listener on form submission event'). */
  suggestedApproach: string;
  /** Relative effort to implement the suggested automation. */
  estimatedEffort: 'low' | 'medium' | 'high';
  /** Specific tools, libraries, or platforms recommended (e.g., 'Zapier', 'Claude API', 'Retool'). */
  toolsOrTechnologies: string[];
  /**
   * Other components (by TIRO type) that must be automated first or concurrently
   * for this recommendation to be viable (e.g., ['trigger', 'input'] for a transformation
   * that depends on automated data ingestion).
   */
  dependentComponents: string[];
}

/**
 * Aggregated automation recommendation for an entire process. Combines
 * per-component recommendations with an overall automation score and the
 * visualization graph for contextual display.
 */
export interface ProcessRecommendation {
  /** The process being evaluated. Foreign key to `ProcessRecord.processId`. */
  processId: string;
  /** Process name, denormalized for display. */
  processName: string;
  /** The source document. Foreign key to `UploadedDocument.documentId`. */
  documentId: string;
  /** Weighted automation score across all components (0-100). */
  overallAutomationScore: number;
  /** Per-component automation recommendations. */
  recommendations: ComponentRecommendation[];
  /** The visualization graph, included for contextual rendering alongside recommendations. */
  visualization: ProcessVisualization;
  /**
   * Overall complexity assessment for automating this process end-to-end.
   * Derived from the combination of component efforts, dependencies, and
   * the proportion of human-classified components.
   */
  processComplexity: 'low' | 'medium' | 'high';
  /** Functional department most likely responsible for this process. */
  departmentCategory: DepartmentCategory;
  /** Quality assessment of the TIRO decomposition (populated by R05 Evaluator). */
  qualityScore?: QualityScore;
}

/**
 * Output of the R04 Recommender for a single process. Contains the full
 * automation recommendation with per-component analysis and scoring.
 */
export interface R04RecommenderResult {
  /** Opaque trace identifier for correlating this result across pipeline rounds. */
  traceId: string;
  /** The process that was evaluated. Foreign key to `ProcessRecord.processId`. */
  processId: string;
  /** Process name, denormalized for logging and display. */
  processName: string;
  /** The complete automation recommendation for this process. */
  recommendation: ProcessRecommendation;
  /** Token consumption for the Recommender API call(s) that produced this result. */
  tokensUsed: { input: number; output: number };
}

// ─────────────────────────────────────────────────────────────────────────────
// ROUND 5: EVALUATOR — Quality scoring of TIRO decompositions
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Quality assessment of a single process's TIRO decomposition.
 * Produced by the R05 Evaluator diplomat. Tells users which decompositions
 * to trust and which need human review.
 */
export interface QualityScore {
  /** Did we capture all processes? (0-100) */
  completeness: number;
  /** Right level of decomposition — not too coarse, not too atomic? (0-100) */
  granularity: number;
  /** Is the human/deterministic/ai label defensible? (0-100) */
  classificationAccuracy: number;
  /** Could an engineer implement the recommendation? (0-100) */
  actionability: number;
  /** Weighted average of the four dimensions (0-100). */
  overall: number;
  /** Summary confidence band derived from overall score. */
  confidence: 'high' | 'medium' | 'low';
}

// ─────────────────────────────────────────────────────────────────────────────
// ROUND 6: CROSS-DOCUMENT SYNTHESIZER — Relationships across documents
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A single relationship discovered between processes across different documents.
 */
export interface CrossDocumentRelationship {
  /** The type of cross-document relationship. */
  type: 'duplicate' | 'dependency' | 'contradiction' | 'orphan';
  /** Process IDs involved in this relationship. */
  processIds: string[];
  /** Process names for display. */
  processNames: string[];
  /** Document names for display. */
  documentNames: string[];
  /** Human-readable description of the relationship. */
  description: string;
  /** Severity of this finding. */
  severity: 'high' | 'medium' | 'low';
}

/**
 * Aggregate cross-document analysis results. Produced by R06 Synthesizer.
 */
export interface CrossDocumentInsights {
  /** All discovered cross-document relationships. */
  relationships: CrossDocumentRelationship[];
  /** Count of duplicate processes found across documents. */
  duplicateCount: number;
  /** Count of process dependencies across documents. */
  dependencyCount: number;
  /** Count of contradictions across documents. */
  contradictionCount: number;
  /** Count of orphan processes (triggers with no source). */
  orphanCount: number;
  /** AI-generated narrative of cross-document findings. */
  summary: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// PIPELINE PROGRESS — SSE events sent to frontend
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Real-time progress event emitted via Server-Sent Events (SSE) during pipeline execution.
 * The frontend pipeline tracker consumes these events to render a live progress view
 * showing which round is active, how many items have been processed, and what is
 * happening right now.
 */
export interface PipelineProgress {
  /** The analysis run this event belongs to (UUID v4). */
  analysisId: string;
  /** Which pipeline round is reporting (1-6). */
  round: 1 | 2 | 3 | 4 | 5 | 6;
  /** Human-readable name of the active round. */
  roundName: 'Extractor' | 'Decomposer' | 'Creator' | 'Recommender' | 'Evaluator' | 'Cross-Document';
  /** Current state of this round. */
  status: 'pending' | 'in-progress' | 'complete' | 'error';
  /** Total number of items to process in this round (documents for R01, processes for R02-R04). */
  itemsTotal: number;
  /** Number of items completed so far. Used with `itemsTotal` for percentage display. */
  itemsProcessed: number;
  /** Description of what is happening right now (e.g., 'Decomposing: Vendor Risk Assessment Review'). */
  currentActivity: string;
  /** ISO 8601 timestamp of when this event was emitted. */
  timestamp: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// ANALYSIS RESULT — Final output
// ─────────────────────────────────────────────────────────────────────────────

/**
 * One row in the automation heatmap. Maps a single process to its per-component
 * automation levels, enabling a color-coded matrix view where users can instantly
 * identify which processes and components are ripe for automation.
 */
export interface HeatmapEntry {
  /** The process this row represents. Foreign key to `ProcessRecord.processId`. */
  processId: string;
  /** Process name for the row label. */
  processName: string;
  /** Source document name for grouping/filtering. */
  documentName: string;
  /** Functional department for hierarchical grouping. */
  departmentCategory: DepartmentCategory;
  /** Automation level for the Trigger component. */
  trigger: AutomationLevel;
  /** Automation level for the Input component. */
  input: AutomationLevel;
  /** Automation level for the Arbitration component(s). */
  arbitration: AutomationLevel;
  /** Automation level for the Definition component(s). */
  definitions: AutomationLevel;
  /** Automation level for the Validation component(s). */
  validations: AutomationLevel;
  /** Automation level for the Transformation component(s). */
  transformations: AutomationLevel;
  /** Automation level for the Output component. */
  output: AutomationLevel;
}

/**
 * A single item in the prioritized automation roadmap. Represents one concrete
 * action the organization should take, ordered by priority (1 = highest).
 * Each item traces back to a specific process and component, with effort
 * estimates, risk assessment, and expected cost savings.
 */
export interface RoadmapItem {
  /** Priority rank (1 = do this first). Lower numbers indicate higher priority. */
  priority: number;
  /** The process this roadmap item applies to. Foreign key to `ProcessRecord.processId`. */
  processId: string;
  /** Process name for display. */
  processName: string;
  /** Which TIRO component should be automated (e.g., 'trigger', 'transformation'). */
  component: string;
  /** Description of how this component currently operates (the "as-is" state). */
  currentState: string;
  /** What should be done to automate this component (the "to-be" state). */
  recommendation: string;
  /** Relative implementation effort. */
  estimatedEffort: 'low' | 'medium' | 'high';
  /** Description of the expected business impact upon completion. */
  expectedImpact: string;
  /** Estimated annual cost savings from automating this component (e.g., '$25,000-$40,000/year'). */
  estimatedCostSavings?: string;
  /** Risk associated with automating this component (considers regulatory, data quality, and dependency risks). */
  riskLevel: 'low' | 'medium' | 'high';
}

/**
 * Performance and cost metrics for a single pipeline round.
 * Used for per-round cost attribution and latency analysis.
 */
export interface RoundMetric {
  /** Pipeline round number (1-4). */
  round: number;
  /** Human-readable round name. */
  roundName: string;
  /** Wall-clock duration of this round in milliseconds. */
  durationMs: number;
  /** Total input tokens consumed by all API calls in this round. */
  inputTokens: number;
  /** Total output tokens generated by all API calls in this round. */
  outputTokens: number;
  /** Estimated cost in USD for this round (based on Opus pricing). */
  cost: number;
}

/**
 * Aggregate performance and cost metrics for the entire analysis run.
 * Provides both totals and per-round breakdowns for cost attribution,
 * latency profiling, and capacity planning.
 */
export interface AnalysisMetrics {
  /** Number of documents analyzed in this run. */
  totalDocuments: number;
  /** Total discrete processes extracted across all documents. */
  totalProcesses: number;
  /** Aggregate input tokens consumed across all rounds and API calls. */
  totalInputTokens: number;
  /** Aggregate output tokens generated across all rounds and API calls. */
  totalOutputTokens: number;
  /** Total estimated cost in USD for the entire analysis run. */
  totalCost: number;
  /** Total wall-clock duration in milliseconds from start to finish. */
  durationMs: number;
  /** Per-round metric breakdowns. */
  roundMetrics: RoundMetric[];
  /** Number of individual items (documents or processes) that failed during the run but did not halt the pipeline. */
  partialFailures: number;
}

/**
 * Summary of a single document's analysis results. Provides a high-level view
 * suitable for the document list in the results dashboard.
 */
export interface DocumentSummary {
  /** Foreign key to `UploadedDocument.documentId`. */
  documentId: string;
  /** Original file name. */
  fileName: string;
  /** Document category. */
  documentType: DocumentType;
  /** Number of discrete processes extracted from this document. */
  processCount: number;
  /** Weighted automation score across all processes in this document (0-100). */
  automationScore: number;
}

/**
 * The complete output of a TPI analysis run. This is the top-level data structure
 * delivered to the frontend after all four pipeline rounds complete.
 *
 * Status values:
 * - `'complete'`: All documents and processes were analyzed successfully.
 * - `'partial'`: Some items failed but the pipeline produced usable results
 *   for the remainder. Check `errorDetails` for specifics.
 * - `'error'`: The pipeline failed entirely. No usable results were produced.
 */
export interface AnalysisResult {
  /** Unique identifier for this analysis run (UUID v4). */
  analysisId: string;
  /** Terminal status of the analysis. */
  status: 'complete' | 'partial' | 'error';
  /** Per-document summaries with process counts and automation scores. */
  documents: DocumentSummary[];
  /** Full TIRO decompositions for every process (R02 output). */
  processes: R02DecompositionResult[];
  /** Visualization graphs for every process (R03 output). */
  visualizations: ProcessVisualization[];
  /** Automation recommendations for every process (R04 output). */
  recommendations: ProcessRecommendation[];
  /** Weighted automation score across all processes and documents (0-100). */
  overallAutomationScore: number;
  /** Per-process, per-component automation level matrix for the heatmap view. */
  heatmapData: HeatmapEntry[];
  /** AI-generated narrative summary of findings, suitable for executive stakeholders. */
  executiveSummary: string;
  /** Prioritized list of concrete automation actions, ordered by business impact. */
  automationRoadmap: RoadmapItem[];
  /** Cross-document relationship analysis (populated by R06 if multiple documents). */
  crossDocumentInsights?: CrossDocumentInsights;
  /** Aggregate and per-round performance/cost metrics. */
  metrics: AnalysisMetrics;
  /** ISO 8601 timestamp of when the analysis completed (or failed). */
  completedAt: string;
  /** Structured error details for individual item failures. Present when status is `'partial'` or `'error'`. */
  errorDetails?: ErrorDetail[];
}
