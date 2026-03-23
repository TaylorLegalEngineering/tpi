// ═══════════════════════════════════════════════════════════════════════════════
// TaylorLegalEngineering_PDP_Src_Types.ts
// Frontend type definitions — mirrors backend types for API responses
// ═══════════════════════════════════════════════════════════════════════════════

export type DocumentType = 'contract' | 'policy' | 'sop' | 'job-description' | 'corporate-plan' | 'playbook';
export type AutomationLevel = 'human' | 'deterministic' | 'ai';
export type AppView = 'upload' | 'processing' | 'results';
export type DepartmentCategory =
  | 'Legal' | 'Finance' | 'HR' | 'IT' | 'Operations'
  | 'Procurement' | 'Executive' | 'Compliance' | 'Sales' | 'Engineering';

export interface ErrorResponse {
  error: string;
  code?: string;
  retryable?: boolean;
}

export interface ProcessDetail {
  confidence: number;
  sourceText: string;
}

export interface UploadResponse {
  analysisId: string;
  documents: Array<{ documentId: string; fileName: string; documentType: DocumentType }>;
}

export interface QualityScore {
  completeness: number;
  granularity: number;
  classificationAccuracy: number;
  actionability: number;
  overall: number;
  confidence: 'high' | 'medium' | 'low';
}

export interface CrossDocumentRelationship {
  type: 'duplicate' | 'dependency' | 'contradiction' | 'orphan';
  processIds: string[];
  processNames: string[];
  documentNames: string[];
  description: string;
  severity: 'high' | 'medium' | 'low';
}

export interface CrossDocumentInsights {
  relationships: CrossDocumentRelationship[];
  duplicateCount: number;
  dependencyCount: number;
  contradictionCount: number;
  orphanCount: number;
  summary: string;
}

export interface PipelineProgress {
  analysisId: string;
  round: 1 | 2 | 3 | 4 | 5 | 6;
  roundName: 'Extractor' | 'Decomposer' | 'Creator' | 'Recommender' | 'Evaluator' | 'Cross-Document';
  status: 'pending' | 'in-progress' | 'complete' | 'error';
  itemsTotal: number;
  itemsProcessed: number;
  currentActivity: string;
  timestamp: string;
}

export interface VisualizationNode {
  nodeId: string;
  type: 'trigger' | 'input' | 'arbitration' | 'definition' | 'validation' | 'transformation' | 'output';
  label: string;
  description: string;
  parentId: string | null;
  depth: number;
}

export interface VisualizationEdge {
  from: string;
  to: string;
  label?: string;
}

export interface ComponentRecommendation {
  component: string;
  componentDescription: string;
  level: AutomationLevel;
  rationale: string;
  suggestedApproach: string;
  estimatedEffort: 'low' | 'medium' | 'high';
  toolsOrTechnologies: string[];
}

export interface ProcessRecommendation {
  processId: string;
  processName: string;
  documentId: string;
  overallAutomationScore: number;
  recommendations: ComponentRecommendation[];
  visualization: {
    processId: string;
    processName: string;
    documentId: string;
    nodes: VisualizationNode[];
    edges: VisualizationEdge[];
  };
  departmentCategory: DepartmentCategory;
  qualityScore?: QualityScore;
}

export interface HeatmapEntry {
  processId: string;
  processName: string;
  documentName: string;
  departmentCategory: DepartmentCategory;
  trigger: AutomationLevel;
  input: AutomationLevel;
  arbitration: AutomationLevel;
  definitions: AutomationLevel;
  validations: AutomationLevel;
  transformations: AutomationLevel;
  output: AutomationLevel;
}

export interface RoadmapItem {
  priority: number;
  processName: string;
  component: string;
  currentState: string;
  recommendation: string;
  estimatedEffort: 'low' | 'medium' | 'high';
  expectedImpact: string;
}

export interface DocumentSummary {
  documentId: string;
  fileName: string;
  documentType: DocumentType;
  processCount: number;
  automationScore: number;
}

export interface AnalysisResult {
  analysisId: string;
  status: 'complete' | 'partial' | 'error';
  documents: DocumentSummary[];
  recommendations: ProcessRecommendation[];
  overallAutomationScore: number;
  heatmapData: HeatmapEntry[];
  executiveSummary: string;
  automationRoadmap: RoadmapItem[];
  crossDocumentInsights?: CrossDocumentInsights;
  metrics: {
    totalDocuments: number;
    totalProcesses: number;
    totalCost: number;
    durationMs: number;
    partialFailures?: number;
  };
  errorDetails?: Array<{ round: number; itemId: string; error: string }>;
  completedAt: string;
}
