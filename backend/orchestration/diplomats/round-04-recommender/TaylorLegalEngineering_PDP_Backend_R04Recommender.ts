// ═══════════════════════════════════════════════════════════════════════════════
// TaylorLegalEngineering_PDP_Backend_R04Recommender.ts
// Round 5 (Recommender): Classify each TIRO component as human vs AI and recommend approaches
// Fan-out: 1 call per process (parallel via parallelWithLimit)
// ═══════════════════════════════════════════════════════════════════════════════

import Anthropic from '@anthropic-ai/sdk';
import { v4 as uuidv4 } from 'uuid';
import { buildR04RecommenderPrompt } from '../../../prompt-library/TaylorLegalEngineering_PDP_Backend_PromptLibrary.js';
import { r05Logger } from '../../../logger/TaylorLegalEngineering_PDP_Backend_Logger.js';
import type { ProcessRecord, ProcessVisualization, ProcessRecommendation, R04RecommenderResult, ComponentRecommendation, AutomationLevel, DepartmentCategory } from '../../../types/TaylorLegalEngineering_PDP_Backend_Types.js';

const client = new Anthropic({
  timeout: 3_600_000,
  defaultHeaders: {
    'anthropic-beta': 'output-128k-2025-02-19,context-1m-2025-08-07'
  }
});

const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 2_000;
const CONCURRENCY_LIMIT = 10;

async function parallelWithLimit<T>(
  tasks: Array<() => Promise<T>>,
  limit: number,
): Promise<PromiseSettledResult<T>[]> {
  const results: PromiseSettledResult<T>[] = new Array(tasks.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < tasks.length) {
      const idx = nextIndex++;
      try { results[idx] = { status: 'fulfilled', value: await tasks[idx]() }; }
      catch (reason) { results[idx] = { status: 'rejected', reason }; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, () => worker()));
  return results;
}

function extractJson(text: string): string {
  const start = text.indexOf('{');
  if (start === -1) throw new Error('No JSON object found in response');
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  throw new Error('Unbalanced braces in JSON response');
}

function isRetryableError(error: unknown): boolean {
  if (error instanceof Anthropic.APIConnectionError) return true;
  if (error instanceof Anthropic.APIConnectionTimeoutError) return true;
  if (error instanceof Anthropic.RateLimitError) return true;
  if (error instanceof Anthropic.InternalServerError) return true;
  if (error instanceof Error && error.message.includes('Unbalanced braces')) return true;
  if (error instanceof SyntaxError) return true;
  if (error instanceof Error && error.message.includes('No JSON object found')) return true;
  return false;
}

async function recommendForProcess(process: ProcessRecord, visualization: ProcessVisualization): Promise<R04RecommenderResult> {
  r05Logger.info(`Generating recommendations: ${process.processName} (processId=${process.processId}, docId=${process.documentId})`);

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const startMs = Date.now();
    try {
      if (attempt > 0) {
        r05Logger.warn(`Retry ${attempt}/${MAX_RETRIES} for process ${process.processId} (${process.processName})`);
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS * attempt));
      }

      const prompt = buildR04RecommenderPrompt(process, visualization);

      const stream = client.messages.stream({
        model: 'claude-opus-4-6',
        max_tokens: 128_000,
        messages: [{ role: 'user', content: prompt }],
      });
      const response = await stream.finalMessage();
      const text = response.content.find(c => c.type === 'text')?.text ?? '';
      const { input_tokens, output_tokens } = response.usage;
      const durationMs = Date.now() - startMs;

      r05Logger.metric('call_duration', durationMs, 'ms');
      const cost = (input_tokens * 15 + output_tokens * 75) / 1_000_000;
      r05Logger.metric('call_cost', cost, 'USD');
      r05Logger.metric('tokens', input_tokens + output_tokens, 'tokens');

      let jsonStr: string;
      try {
        jsonStr = extractJson(text);
      } catch (jsonError) {
        r05Logger.error(`R04 JSON extraction failed for process ${process.processId} (${process.processName}). Response preview: ${text.slice(0, 500)}`, jsonError);
        throw jsonError;
      }

      let parsed: { overallAutomationScore: number; departmentCategory?: DepartmentCategory; recommendations: ComponentRecommendation[] };
      try {
        parsed = JSON.parse(jsonStr);
      } catch (parseError) {
        r05Logger.error(`R04 JSON parse failed for process ${process.processId} (${process.processName}). Raw JSON preview: ${jsonStr.slice(0, 500)}`, parseError);
        throw parseError;
      }

      const componentRecs: ComponentRecommendation[] = parsed.recommendations.map(rec => ({
        ...rec,
        dependentComponents: (rec as unknown as Record<string, unknown>).dependentComponents as string[] ?? [],
      }));

      const humanCount = componentRecs.filter(r => r.level === ('human' as AutomationLevel)).length;
      const totalComponents = componentRecs.length;
      const highEffortCount = componentRecs.filter(r => r.estimatedEffort === 'high').length;
      const processComplexity: 'low' | 'medium' | 'high' =
        humanCount > totalComponents * 0.5 || highEffortCount > totalComponents * 0.5 ? 'high' :
        humanCount > totalComponents * 0.2 || highEffortCount > totalComponents * 0.2 ? 'medium' : 'low';

      const recommendation: ProcessRecommendation = {
        processId: process.processId,
        processName: process.processName,
        documentId: process.documentId,
        overallAutomationScore: parsed.overallAutomationScore,
        departmentCategory: parsed.departmentCategory ?? 'Operations',
        recommendations: componentRecs,
        visualization,
        processComplexity,
      };

      r05Logger.info(`Recommendations for "${process.processName}" (processId=${process.processId}): score ${parsed.overallAutomationScore}/100, ${parsed.recommendations.length} components classified, ${durationMs}ms, cost=$${cost.toFixed(4)}`);

      return {
        traceId: uuidv4(),
        processId: process.processId,
        processName: process.processName,
        recommendation,
        tokensUsed: { input: input_tokens, output: output_tokens },
      };
    } catch (error) {
      if (attempt < MAX_RETRIES && isRetryableError(error)) {
        r05Logger.warn(`Retryable error for process ${process.processId} (${process.processName}), attempt ${attempt + 1}/${MAX_RETRIES}`, error);
        continue;
      }
      throw error;
    }
  }

  throw new Error(`R04: Exhausted ${MAX_RETRIES} retries for process ${process.processId} (${process.processName})`);
}

export async function runR04Recommender(
  processes: ProcessRecord[],
  visualizations: ProcessVisualization[]
): Promise<R04RecommenderResult[]> {
  r05Logger.info(`Starting Round 4: Generating recommendations for ${visualizations.length} processes`);
  const startMs = Date.now();

  const vizMap = new Map(visualizations.map(v => [v.processId, v]));

  const callInputs = processes.flatMap(proc => {
    const viz = vizMap.get(proc.processId);
    return viz ? [{ proc, viz }] : [];
  });

  const results = await parallelWithLimit(
    callInputs.map(({ proc, viz }) => () => recommendForProcess(proc, viz)),
    CONCURRENCY_LIMIT,
  );

  const recommendations: R04RecommenderResult[] = [];
  const failedIds: string[] = [];
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    if (result.status === 'fulfilled') {
      recommendations.push(result.value);
    } else {
      const failedProc = callInputs[i].proc;
      failedIds.push(failedProc.processId);
      r05Logger.error(`Recommendation generation failed for ${failedProc.processId} (${failedProc.processName})`, result.reason);
    }
  }

  r05Logger.info(`Round 4 complete: ${recommendations.length} processes with recommendations in ${Date.now() - startMs}ms`);
  if (failedIds.length > 0) {
    r05Logger.error(`Round 4 failures: ${failedIds.length} processes failed [${failedIds.join(', ')}]`);
  }

  return recommendations;
}
