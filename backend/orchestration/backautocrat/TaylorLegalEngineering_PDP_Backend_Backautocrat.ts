// ═══════════════════════════════════════════════════════════════════════════════
// TaylorLegalEngineering_PDP_Backend_Backautocrat.ts
// TIRO Process Intelligence — 6-Round Pipeline Orchestrator
// R01 Extractor → R02 Decomposer → R03 Cross-Document →
// R04 Creator → R05 Recommender → R06 Evaluator
// ═══════════════════════════════════════════════════════════════════════════════

import Anthropic from '@anthropic-ai/sdk';
import { v4 as uuidv4 } from 'uuid';
import { runR01Extractor } from '../diplomats/round-01-extractor/TaylorLegalEngineering_PDP_Backend_R01Extractor.js';
import { runR02Decomposer } from '../diplomats/round-02-decomposer/TaylorLegalEngineering_PDP_Backend_R02Decomposer.js';
import { runR03Creator } from '../diplomats/round-03-creator/TaylorLegalEngineering_PDP_Backend_R03Creator.js';
import { runR04Recommender } from '../diplomats/round-04-recommender/TaylorLegalEngineering_PDP_Backend_R04Recommender.js';
import { runR05CrossDocument } from '../diplomats/round-05-cross-document/TaylorLegalEngineering_PDP_Backend_R05CrossDocument.js';
import { runR06Evaluator } from '../diplomats/round-06-evaluator/TaylorLegalEngineering_PDP_Backend_R06Evaluator.js';
import { backautocratLogger, formatDuration, formatTokens, formatCost } from '../../logger/TaylorLegalEngineering_PDP_Backend_Logger.js';
import type {
  UploadedDocument, ProcessRecord, AnalysisResult, PipelineProgress,
  R01ExtractionResult, R02DecompositionResult, R03CreatorResult, R04RecommenderResult,
  DocumentSummary, HeatmapEntry, RoadmapItem, RoundMetric, AutomationLevel,
  QualityScore, CrossDocumentInsights,
} from '../../types/TaylorLegalEngineering_PDP_Backend_Types.js';

type ProgressCallback = (progress: PipelineProgress) => void;

const synthesisClient = new Anthropic({
  timeout: 3_600_000,
  defaultHeaders: {
    'anthropic-beta': 'output-128k-2025-02-19,context-1m-2025-08-07'
  }
});

function emitProgress(
  cb: ProgressCallback,
  analysisId: string,
  round: 1 | 2 | 3 | 4 | 5 | 6,
  roundName: PipelineProgress['roundName'],
  status: PipelineProgress['status'],
  itemsTotal: number,
  itemsProcessed: number,
  currentActivity: string,
): void {
  cb({
    analysisId, round, roundName, status,
    itemsTotal, itemsProcessed, currentActivity,
    timestamp: new Date().toISOString(),
  });
}

function buildHeatmap(
  r04Results: R04RecommenderResult[],
  extractions: R01ExtractionResult[],
): HeatmapEntry[] {
  const docNameMap = new Map(extractions.map(e => [e.documentId, e.fileName]));

  return r04Results.map(r => {
    const recs = r.recommendation.recommendations;
    const findLevel = (comp: string): AutomationLevel =>
      recs.find(rc => rc.component === comp)?.level ?? 'human';

    return {
      processId: r.processId,
      processName: r.processName,
      documentName: docNameMap.get(r.recommendation.documentId) ?? 'Unknown',
      departmentCategory: r.recommendation.departmentCategory,
      trigger: findLevel('trigger'),
      input: findLevel('input'),
      arbitration: findLevel('arbitration'),
      definitions: findLevel('definition'),
      validations: findLevel('validation'),
      transformations: findLevel('transformation'),
      output: findLevel('output'),
    };
  });
}

function buildRoadmap(r04Results: R04RecommenderResult[]): RoadmapItem[] {
  const items: RoadmapItem[] = [];

  for (const r of r04Results) {
    for (const rec of r.recommendation.recommendations) {
      if (rec.level !== 'human') {
        items.push({
          priority: 0,
          processId: r.processId,
          processName: r.processName,
          component: rec.component,
          currentState: rec.componentDescription,
          recommendation: rec.suggestedApproach,
          estimatedEffort: rec.estimatedEffort,
          expectedImpact: rec.rationale,
          riskLevel: rec.level === 'deterministic' ? 'low' : 'medium',
        });
      }
    }
  }

  items.sort((a, b) => {
    const effortOrder = { low: 0, medium: 1, high: 2 };
    return effortOrder[a.estimatedEffort] - effortOrder[b.estimatedEffort];
  });

  return items.map((item, i) => ({ ...item, priority: i + 1 }));
}

async function generateExecutiveSummary(
  extractions: R01ExtractionResult[],
  r04Results: R04RecommenderResult[],
  overallScore: number,
  roadmap: RoadmapItem[],
): Promise<string> {
  const totalProcesses = extractions.reduce((s, e) => s + e.processes.length, 0);
  const docSummaries = extractions.map(e => `${e.fileName} (${e.documentType}): ${e.processes.length} processes`).join('\n');
  const topAutomatable = r04Results
    .sort((a, b) => b.recommendation.overallAutomationScore - a.recommendation.overallAutomationScore)
    .slice(0, 5)
    .map(r => `${r.processName}: ${r.recommendation.overallAutomationScore}/100`).join('\n');

  const effortCounts = { low: 0, medium: 0, high: 0 };
  for (const item of roadmap) effortCounts[item.estimatedEffort]++;
  const effortDistribution = `Low effort: ${effortCounts.low}, Medium effort: ${effortCounts.medium}, High effort: ${effortCounts.high}`;

  const criticalNonAutomatable = r04Results
    .filter(r => r.recommendation.overallAutomationScore < 30)
    .map(r => `${r.processName}: ${r.recommendation.overallAutomationScore}/100`)
    .join('\n');

  const quickWins = roadmap
    .filter(item => item.estimatedEffort === 'low')
    .slice(0, 3)
    .map(item => `${item.processName} (${item.component}): ${item.recommendation}`)
    .join('\n');

  const prompt = `Generate a concise executive summary (4-5 paragraphs) for a TIRO Process Intelligence analysis.

ANALYSIS RESULTS:
- Documents analyzed: ${extractions.length}
- Total processes extracted: ${totalProcesses}
- Overall automation score: ${overallScore}/100

DOCUMENTS:
${docSummaries}

TOP 5 MOST AUTOMATABLE PROCESSES:
${topAutomatable}

EFFORT DISTRIBUTION:
${effortDistribution}

${criticalNonAutomatable.length > 0 ? `CRITICAL PROCESSES REQUIRING HUMAN JUDGMENT (score < 30):\n${criticalNonAutomatable}` : 'No critical processes scored below 30 — all processes have some automation potential.'}

${quickWins.length > 0 ? `TOP 3 QUICK WINS (low effort, high automation potential):\n${quickWins}` : 'No low-effort quick wins identified.'}

Write a professional executive summary that:
1. States what was analyzed and key findings
2. Highlights the effort distribution (how many items are low vs. medium vs. high effort)
3. Calls out any critical processes that require human judgment and cannot be automated
4. Identifies the top quick wins (low effort + high automation score)
5. Provides a clear recommendation for next steps

Keep it under 400 words. No markdown headers. Plain prose.`;

  const stream = synthesisClient.messages.stream({
    model: 'claude-opus-4-6',
    max_tokens: 4_096,
    messages: [{ role: 'user', content: prompt }],
  });
  const response = await stream.finalMessage();
  return response.content.find(c => c.type === 'text')?.text ?? '';
}

export async function runPipeline(
  documents: UploadedDocument[],
  onProgress: ProgressCallback,
): Promise<AnalysisResult> {
  const analysisId = uuidv4();
  const pipelineStart = Date.now();
  const roundMetrics: RoundMetric[] = [];
  let partialFailures = 0;

  backautocratLogger.divider('PIPELINE START');
  backautocratLogger.info(`Analysis ID: ${analysisId}`);
  backautocratLogger.info(`Documents (${documents.length}):`);
  for (const doc of documents) {
    backautocratLogger.info(`  ${doc.fileName} [${doc.documentType}] ${(doc.textContent.length / 1024).toFixed(1)} KB`);
  }

  // ─── ROUND 1: EXTRACTOR ─────────────────────────────────────────────
  emitProgress(onProgress, analysisId, 1, 'Extractor', 'in-progress', documents.length, 0, 'Extracting processes from documents...');
  const r01Start = Date.now();
  const extractions = await runR01Extractor(documents);
  const r01Tokens = extractions.reduce((s, e) => ({ input: s.input + e.tokensUsed.input, output: s.output + e.tokensUsed.output }), { input: 0, output: 0 });
  roundMetrics.push({ round: 1, roundName: 'Extractor', durationMs: Date.now() - r01Start, inputTokens: r01Tokens.input, outputTokens: r01Tokens.output, cost: (r01Tokens.input * 15 + r01Tokens.output * 75) / 1_000_000 });
  const r01Failures = documents.length - extractions.length;
  if (r01Failures > 0) {
    partialFailures += r01Failures;
    backautocratLogger.warn(`R01 partial failures: ${r01Failures}/${documents.length} documents failed extraction`);
  }
  emitProgress(onProgress, analysisId, 1, 'Extractor', 'complete', documents.length, extractions.length, `Extraction complete${r01Failures > 0 ? ` (${r01Failures} failed)` : ''}`);

  const allProcesses: ProcessRecord[] = extractions.flatMap(e => e.processes);
  backautocratLogger.divider();
  for (const ext of extractions) {
    backautocratLogger.info(`  ${ext.fileName}: ${ext.processes.length} processes extracted`);
  }
  backautocratLogger.summary({
    'Duration': formatDuration(Date.now() - r01Start),
    'Documents': `${extractions.length}/${documents.length} succeeded`,
    'Processes': allProcesses.length,
    'Tokens': `${formatTokens(r01Tokens.input)} in / ${formatTokens(r01Tokens.output)} out`,
    'Cost': formatCost(roundMetrics[roundMetrics.length - 1].cost),
  });

  if (allProcesses.length === 0) {
    backautocratLogger.error('R01 extracted 0 processes — cannot continue pipeline');
    const emptyResult: AnalysisResult = {
      analysisId,
      status: 'complete',
      documents: extractions.map(e => ({
        documentId: e.documentId,
        fileName: e.fileName,
        documentType: e.documentType,
        processCount: 0,
        automationScore: 0,
      })),
      processes: [],
      visualizations: [],
      recommendations: [],
      overallAutomationScore: 0,
      heatmapData: [],
      executiveSummary: 'No discrete processes could be extracted from the uploaded documents. Please verify the documents contain describable business processes, workflows, or procedures and try again.',
      automationRoadmap: [],
      metrics: {
        totalDocuments: documents.length,
        totalProcesses: 0,
        totalInputTokens: r01Tokens.input,
        totalOutputTokens: r01Tokens.output,
        totalCost: (r01Tokens.input * 15 + r01Tokens.output * 75) / 1_000_000,
        durationMs: Date.now() - pipelineStart,
        roundMetrics,
        partialFailures,
      },
      completedAt: new Date().toISOString(),
    };
    return emptyResult;
  }

  // ─── ROUND 2: DECOMPOSER ───────────────────────────────────────────
  backautocratLogger.divider('Round 2: Decomposer');
  backautocratLogger.info(`Decomposing ${allProcesses.length} processes (concurrency=10, 1 API call each)`);
  emitProgress(onProgress, analysisId, 2, 'Decomposer', 'in-progress', allProcesses.length, 0, 'Decomposing processes into TIRO...');
  const r02Start = Date.now();
  const decompositions = await runR02Decomposer(allProcesses);
  const r02Tokens = decompositions.reduce((s, d) => ({ input: s.input + d.tokensUsed.input, output: s.output + d.tokensUsed.output }), { input: 0, output: 0 });
  roundMetrics.push({ round: 2, roundName: 'Decomposer', durationMs: Date.now() - r02Start, inputTokens: r02Tokens.input, outputTokens: r02Tokens.output, cost: (r02Tokens.input * 15 + r02Tokens.output * 75) / 1_000_000 });
  const r02Failures = allProcesses.length - decompositions.length;
  if (r02Failures > 0) {
    partialFailures += r02Failures;
    backautocratLogger.warn(`R02 partial failures: ${r02Failures}/${allProcesses.length} processes failed decomposition`);
  }
  emitProgress(onProgress, analysisId, 2, 'Decomposer', 'complete', allProcesses.length, decompositions.length, `Decomposition complete${r02Failures > 0 ? ` (${r02Failures} failed)` : ''}`);

  {
    const avgCompleteness = decompositions.length > 0
      ? (decompositions.reduce((s, d) => s + d.completenessScore, 0) / decompositions.length).toFixed(2)
      : '0.00';
    backautocratLogger.summary({
      'Duration': formatDuration(Date.now() - r02Start),
      'Decomposed': `${decompositions.length}/${allProcesses.length}`,
      'Avg completeness': avgCompleteness,
      'Tokens': `${formatTokens(r02Tokens.input)} in / ${formatTokens(r02Tokens.output)} out`,
      'Cost': formatCost(roundMetrics[roundMetrics.length - 1].cost),
      'Running total': formatCost(roundMetrics.reduce((s, m) => s + m.cost, 0)),
    });
  }

  if (decompositions.length === 0) {
    backautocratLogger.error('R02 produced 0 decompositions — cannot continue pipeline');
    const totalInputTokens = roundMetrics.reduce((s, m) => s + m.inputTokens, 0);
    const totalOutputTokens = roundMetrics.reduce((s, m) => s + m.outputTokens, 0);
    return {
      analysisId,
      status: 'complete',
      documents: extractions.map(e => ({ documentId: e.documentId, fileName: e.fileName, documentType: e.documentType, processCount: e.processes.length, automationScore: 0 })),
      processes: [],
      visualizations: [],
      recommendations: [],
      overallAutomationScore: 0,
      heatmapData: [],
      executiveSummary: `Extracted ${allProcesses.length} processes but TIRO decomposition produced 0 results. The documents may contain processes that are too abstract for structural analysis.`,
      automationRoadmap: [],
      metrics: { totalDocuments: documents.length, totalProcesses: allProcesses.length, totalInputTokens, totalOutputTokens, totalCost: (totalInputTokens * 15 + totalOutputTokens * 75) / 1_000_000, durationMs: Date.now() - pipelineStart, roundMetrics, partialFailures },
      completedAt: new Date().toISOString(),
    };
  }

  // ─── ROUND 3: CROSS-DOCUMENT ───────────────────────────────────────
  backautocratLogger.divider('Round 3: Cross-Document');
  let crossDocumentInsights: CrossDocumentInsights | undefined;
  if (extractions.length > 1) {
    emitProgress(onProgress, analysisId, 3, 'Cross-Document', 'in-progress', 1, 0, 'Analyzing cross-document relationships...');
    const crossDocStart = Date.now();
    try {
      const crossDocResult = await runR05CrossDocument(allProcesses, extractions);
      crossDocumentInsights = crossDocResult.insights;
      roundMetrics.push({ round: 3, roundName: 'Cross-Document', durationMs: Date.now() - crossDocStart, inputTokens: crossDocResult.tokens.input, outputTokens: crossDocResult.tokens.output, cost: (crossDocResult.tokens.input * 15 + crossDocResult.tokens.output * 75) / 1_000_000 });
    } catch (err) {
      backautocratLogger.warn('R03 Cross-Document failed (non-fatal, continuing without cross-doc insights)', err);
      roundMetrics.push({ round: 3, roundName: 'Cross-Document', durationMs: Date.now() - crossDocStart, inputTokens: 0, outputTokens: 0, cost: 0 });
    }
    emitProgress(onProgress, analysisId, 3, 'Cross-Document', 'complete', 1, 1, `Cross-document analysis complete (${crossDocumentInsights?.relationships.length ?? 0} relationships found)`);
  }

  // ─── ROUND 4: CREATOR ──────────────────────────────────────────────
  backautocratLogger.divider('Round 4: Creator');
  backautocratLogger.info(`Creating visualizations for ${decompositions.length} processes`);
  emitProgress(onProgress, analysisId, 4, 'Creator', 'in-progress', decompositions.length, 0, 'Creating TIRO visualizations...');
  const creatorStart = Date.now();
  const creations = await runR03Creator(allProcesses, decompositions);
  const creatorTokens = creations.reduce((s, c) => ({ input: s.input + c.tokensUsed.input, output: s.output + c.tokensUsed.output }), { input: 0, output: 0 });
  roundMetrics.push({ round: 4, roundName: 'Creator', durationMs: Date.now() - creatorStart, inputTokens: creatorTokens.input, outputTokens: creatorTokens.output, cost: (creatorTokens.input * 15 + creatorTokens.output * 75) / 1_000_000 });
  const creatorFailures = decompositions.length - creations.length;
  if (creatorFailures > 0) {
    partialFailures += creatorFailures;
    backautocratLogger.warn(`R04 partial failures: ${creatorFailures}/${decompositions.length} processes failed visualization`);
  }
  emitProgress(onProgress, analysisId, 4, 'Creator', 'complete', decompositions.length, creations.length, `Visualizations created${creatorFailures > 0 ? ` (${creatorFailures} failed)` : ''}`);

  const visualizations = creations.map(c => c.visualization);

  if (visualizations.length === 0) {
    backautocratLogger.error('R04 produced 0 visualizations — cannot continue pipeline');
    const totalInputTokens = roundMetrics.reduce((s, m) => s + m.inputTokens, 0);
    const totalOutputTokens = roundMetrics.reduce((s, m) => s + m.outputTokens, 0);
    return {
      analysisId,
      status: 'complete',
      documents: extractions.map(e => ({ documentId: e.documentId, fileName: e.fileName, documentType: e.documentType, processCount: e.processes.length, automationScore: 0 })),
      processes: decompositions,
      visualizations: [],
      recommendations: [],
      overallAutomationScore: 0,
      heatmapData: [],
      executiveSummary: `Extracted ${allProcesses.length} processes and decomposed ${decompositions.length} into TIRO, but visualization creation failed for all processes.`,
      automationRoadmap: [],
      crossDocumentInsights,
      metrics: { totalDocuments: documents.length, totalProcesses: allProcesses.length, totalInputTokens, totalOutputTokens, totalCost: (totalInputTokens * 15 + totalOutputTokens * 75) / 1_000_000, durationMs: Date.now() - pipelineStart, roundMetrics, partialFailures },
      completedAt: new Date().toISOString(),
    };
  }

  // ─── ROUND 5: RECOMMENDER ──────────────────────────────────────────
  backautocratLogger.divider('Round 5: Recommender');
  backautocratLogger.info(`Scoring automation potential for ${visualizations.length} processes`);
  emitProgress(onProgress, analysisId, 5, 'Recommender', 'in-progress', visualizations.length, 0, 'Generating automation recommendations...');
  const recommenderStart = Date.now();
  const recommenderResults = await runR04Recommender(allProcesses, visualizations);
  const recommenderTokens = recommenderResults.reduce((s, r) => ({ input: s.input + r.tokensUsed.input, output: s.output + r.tokensUsed.output }), { input: 0, output: 0 });
  roundMetrics.push({ round: 5, roundName: 'Recommender', durationMs: Date.now() - recommenderStart, inputTokens: recommenderTokens.input, outputTokens: recommenderTokens.output, cost: (recommenderTokens.input * 15 + recommenderTokens.output * 75) / 1_000_000 });
  const recommenderFailures = visualizations.length - recommenderResults.length;
  if (recommenderFailures > 0) {
    partialFailures += recommenderFailures;
    backautocratLogger.warn(`R05 partial failures: ${recommenderFailures}/${visualizations.length} processes failed recommendation`);
  }
  emitProgress(onProgress, analysisId, 5, 'Recommender', 'complete', visualizations.length, recommenderResults.length, `Recommendations complete${recommenderFailures > 0 ? ` (${recommenderFailures} failed)` : ''}`);

  {
    const scores = recommenderResults.map(r => r.recommendation.overallAutomationScore);
    const avgScore = scores.length > 0 ? Math.round(scores.reduce((s, v) => s + v, 0) / scores.length) : 0;
    const high = scores.filter(s => s >= 75).length;
    const medium = scores.filter(s => s >= 40 && s < 75).length;
    const low = scores.filter(s => s < 40).length;
    backautocratLogger.summary({
      'Duration': formatDuration(Date.now() - recommenderStart),
      'Scored': `${recommenderResults.length}/${visualizations.length}`,
      'Avg automation': `${avgScore}/100`,
      'Distribution': `${high} high (75+) | ${medium} medium (40-74) | ${low} low (<40)`,
      'Tokens': `${formatTokens(recommenderTokens.input)} in / ${formatTokens(recommenderTokens.output)} out`,
      'Cost': formatCost(roundMetrics[roundMetrics.length - 1].cost),
      'Running total': formatCost(roundMetrics.reduce((s, m) => s + m.cost, 0)),
    });
  }

  // ─── ROUND 6: EVALUATOR ────────────────────────────────────────────
  backautocratLogger.divider('Round 6: Evaluator');
  backautocratLogger.info(`Evaluating quality for ${recommenderResults.length} decompositions`);
  emitProgress(onProgress, analysisId, 6, 'Evaluator', 'in-progress', recommenderResults.length, 0, 'Evaluating decomposition quality...');
  const evaluatorStart = Date.now();
  let qualityScores = new Map<string, QualityScore>();
  try {
    const evaluatorResult = await runR06Evaluator(recommenderResults, decompositions);
    qualityScores = evaluatorResult.scores;
    roundMetrics.push({ round: 6, roundName: 'Evaluator', durationMs: Date.now() - evaluatorStart, inputTokens: evaluatorResult.tokens.input, outputTokens: evaluatorResult.tokens.output, cost: (evaluatorResult.tokens.input * 15 + evaluatorResult.tokens.output * 75) / 1_000_000 });
  } catch (err) {
    backautocratLogger.warn('R06 Evaluator failed (non-fatal, continuing without quality scores)', err);
    roundMetrics.push({ round: 6, roundName: 'Evaluator', durationMs: Date.now() - evaluatorStart, inputTokens: 0, outputTokens: 0, cost: 0 });
  }
  emitProgress(onProgress, analysisId, 6, 'Evaluator', 'complete', recommenderResults.length, qualityScores.size, `Quality evaluation complete (${qualityScores.size} scored)`);

  // ─── SYNTHESIS ─────────────────────────────────────────────────────
  // Attach quality scores to recommendations
  const recommendations = recommenderResults.map(r => {
    const qs = qualityScores.get(r.processId);
    return qs ? { ...r.recommendation, qualityScore: qs } : r.recommendation;
  });
  const overallScore = recommendations.length > 0
    ? Math.round(recommendations.reduce((s, r) => s + r.overallAutomationScore, 0) / recommendations.length)
    : 0;

  const heatmapData = buildHeatmap(recommenderResults, extractions);
  const automationRoadmap = buildRoadmap(recommenderResults);
  const executiveSummary = await generateExecutiveSummary(extractions, recommenderResults, overallScore, automationRoadmap);

  const docSummaries: DocumentSummary[] = extractions.map(e => {
    const docRecs = recommendations.filter(r => r.documentId === e.documentId);
    const docScore = docRecs.length > 0
      ? Math.round(docRecs.reduce((s, r) => s + r.overallAutomationScore, 0) / docRecs.length)
      : 0;
    return {
      documentId: e.documentId,
      fileName: e.fileName,
      documentType: e.documentType,
      processCount: e.processes.length,
      automationScore: docScore,
    };
  });

  const totalInputTokens = roundMetrics.reduce((s, m) => s + m.inputTokens, 0);
  const totalOutputTokens = roundMetrics.reduce((s, m) => s + m.outputTokens, 0);

  const result: AnalysisResult = {
    analysisId,
    status: partialFailures > 0 ? 'partial' : 'complete',
    documents: docSummaries,
    processes: decompositions,
    visualizations,
    recommendations,
    overallAutomationScore: overallScore,
    heatmapData,
    executiveSummary,
    automationRoadmap,
    crossDocumentInsights,
    metrics: {
      totalDocuments: documents.length,
      totalProcesses: allProcesses.length,
      totalInputTokens,
      totalOutputTokens,
      totalCost: (totalInputTokens * 15 + totalOutputTokens * 75) / 1_000_000,
      durationMs: Date.now() - pipelineStart,
      roundMetrics,
      partialFailures,
    },
    completedAt: new Date().toISOString(),
  };

  backautocratLogger.divider('PIPELINE COMPLETE');
  backautocratLogger.summary({
    'Analysis ID': analysisId,
    'Total duration': formatDuration(result.metrics.durationMs),
    'Documents': `${documents.length}`,
    'Processes': `${allProcesses.length} extracted, ${decompositions.length} decomposed, ${recommendations.length} scored`,
    'Automation score': `${overallScore}/100`,
    'Total tokens': `${formatTokens(totalInputTokens)} in / ${formatTokens(totalOutputTokens)} out`,
    'Total cost': formatCost(result.metrics.totalCost),
    'Partial failures': `${partialFailures}`,
    'Status': result.status,
  });
  backautocratLogger.divider();
  backautocratLogger.info('Per-round breakdown:');
  for (const rm of roundMetrics) {
    backautocratLogger.info(`  R${rm.round} ${rm.roundName.padEnd(14)} ${formatDuration(rm.durationMs).padStart(8)}  ${formatTokens(rm.inputTokens + rm.outputTokens).padStart(7)} tokens  ${formatCost(rm.cost)}`);
  }

  return result;
}
