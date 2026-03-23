// ═══════════════════════════════════════════════════════════════════════════════
// TaylorLegalEngineering_PDP_Backend_R03Creator.ts
// Round 4 (Creator): Create TIRO visualization data structures
// Fan-out: 1 call per decomposed process (parallel via parallelWithLimit)
// ═══════════════════════════════════════════════════════════════════════════════

import Anthropic from '@anthropic-ai/sdk';
import { v4 as uuidv4 } from 'uuid';
import { buildR03CreatorPrompt } from '../../../prompt-library/TaylorLegalEngineering_PDP_Backend_PromptLibrary.js';
import { r04Logger } from '../../../logger/TaylorLegalEngineering_PDP_Backend_Logger.js';
import type { ProcessRecord, R02DecompositionResult, ProcessVisualization, R03CreatorResult, VisualizationNode, VisualizationEdge } from '../../../types/TaylorLegalEngineering_PDP_Backend_Types.js';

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

async function createVisualization(process: ProcessRecord, decomposition: R02DecompositionResult): Promise<R03CreatorResult> {
  r04Logger.info(`Creating visualization: ${process.processName} (processId=${process.processId}, docId=${process.documentId})`);

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const startMs = Date.now();
    try {
      if (attempt > 0) {
        r04Logger.warn(`Retry ${attempt}/${MAX_RETRIES} for process ${process.processId} (${process.processName})`);
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS * attempt));
      }

      const prompt = buildR03CreatorPrompt(process, decomposition.tiro);

      const stream = client.messages.stream({
        model: 'claude-opus-4-6',
        max_tokens: 128_000,
        messages: [{ role: 'user', content: prompt }],
      });
      const response = await stream.finalMessage();
      const text = response.content.find(c => c.type === 'text')?.text ?? '';
      const { input_tokens, output_tokens } = response.usage;
      const durationMs = Date.now() - startMs;

      r04Logger.metric('call_duration', durationMs, 'ms');
      const cost = (input_tokens * 15 + output_tokens * 75) / 1_000_000;
      r04Logger.metric('call_cost', cost, 'USD');
      r04Logger.metric('tokens', input_tokens + output_tokens, 'tokens');

      let jsonStr: string;
      try {
        jsonStr = extractJson(text);
      } catch (jsonError) {
        r04Logger.error(`R03 JSON extraction failed for process ${process.processId} (${process.processName}). Response preview: ${text.slice(0, 500)}`, jsonError);
        throw jsonError;
      }

      let parsed: { nodes: VisualizationNode[]; edges: VisualizationEdge[] };
      try {
        parsed = JSON.parse(jsonStr);
      } catch (parseError) {
        r04Logger.error(`R03 JSON parse failed for process ${process.processId} (${process.processName}). Raw JSON preview: ${jsonStr.slice(0, 500)}`, parseError);
        throw parseError;
      }

      const visualization: ProcessVisualization = {
        processId: process.processId,
        processName: process.processName,
        documentId: process.documentId,
        nodes: parsed.nodes,
        edges: parsed.edges,
        tiro: decomposition.tiro,
      };

      r04Logger.info(`Created visualization for "${process.processName}" (processId=${process.processId}, ${parsed.nodes.length} nodes, ${parsed.edges.length} edges) in ${durationMs}ms, cost=$${cost.toFixed(4)}`);

      return {
        traceId: uuidv4(),
        processId: process.processId,
        processName: process.processName,
        visualization,
        tokensUsed: { input: input_tokens, output: output_tokens },
      };
    } catch (error) {
      if (attempt < MAX_RETRIES && isRetryableError(error)) {
        r04Logger.warn(`Retryable error for process ${process.processId} (${process.processName}), attempt ${attempt + 1}/${MAX_RETRIES}`, error);
        continue;
      }
      throw error;
    }
  }

  throw new Error(`R03: Exhausted ${MAX_RETRIES} retries for process ${process.processId} (${process.processName})`);
}

export async function runR03Creator(
  processes: ProcessRecord[],
  decompositions: R02DecompositionResult[]
): Promise<R03CreatorResult[]> {
  r04Logger.info(`Starting Round 3: Creating visualizations for ${decompositions.length} processes`);
  const startMs = Date.now();

  const decompMap = new Map(decompositions.map(d => [d.processId, d]));

  const callInputs = processes.flatMap(proc => {
    const decomp = decompMap.get(proc.processId);
    return decomp ? [{ proc, decomp }] : [];
  });

  const results = await parallelWithLimit(
    callInputs.map(({ proc, decomp }) => () => createVisualization(proc, decomp)),
    CONCURRENCY_LIMIT,
  );

  const creations: R03CreatorResult[] = [];
  const failedIds: string[] = [];
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    if (result.status === 'fulfilled') {
      creations.push(result.value);
    } else {
      const failedProc = callInputs[i].proc;
      failedIds.push(failedProc.processId);
      r04Logger.error(`Visualization creation failed for ${failedProc.processId} (${failedProc.processName})`, result.reason);
    }
  }

  r04Logger.info(`Round 3 complete: ${creations.length} visualizations in ${Date.now() - startMs}ms`);
  if (failedIds.length > 0) {
    r04Logger.error(`Round 3 failures: ${failedIds.length} processes failed [${failedIds.join(', ')}]`);
  }

  return creations;
}
