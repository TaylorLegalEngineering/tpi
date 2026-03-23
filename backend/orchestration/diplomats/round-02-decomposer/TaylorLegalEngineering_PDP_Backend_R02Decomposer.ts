// ═══════════════════════════════════════════════════════════════════════════════
// TaylorLegalEngineering_PDP_Backend_R02Decomposer.ts
// Round 2: Decompose each process into TIRO components
// Architecture: single comprehensive API call per process
//   Covers structural, implicit, and compliance perspectives in one pass
// Fan-out: all processes run in parallel via parallelWithLimit
// ═══════════════════════════════════════════════════════════════════════════════

import Anthropic from '@anthropic-ai/sdk';
import { v4 as uuidv4 } from 'uuid';
import { buildR02DecomposerPrompt } from '../../../prompt-library/TaylorLegalEngineering_PDP_Backend_PromptLibrary.js';
import { r02Logger } from '../../../logger/TaylorLegalEngineering_PDP_Backend_Logger.js';
import type { ProcessRecord, TiroDecomposition, R02DecompositionResult } from '../../../types/TaylorLegalEngineering_PDP_Backend_Types.js';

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

async function decomposeProcess(process: ProcessRecord): Promise<R02DecompositionResult> {
  r02Logger.info(`Decomposing: ${process.processName} (processId=${process.processId}, docId=${process.documentId})`);

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const startMs = Date.now();
    try {
      if (attempt > 0) {
        r02Logger.warn(`Retry ${attempt}/${MAX_RETRIES} for process ${process.processId} (${process.processName})`);
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS * attempt));
      }

      const prompt = buildR02DecomposerPrompt(process, process.documentType);
      const stream = client.messages.stream({
        model: 'claude-opus-4-6',
        max_tokens: 128_000,
        messages: [{ role: 'user', content: prompt }],
      });
      const response = await stream.finalMessage();
      const text = response.content.find(c => c.type === 'text')?.text ?? '';
      const { input_tokens, output_tokens } = response.usage;

      const jsonStr = extractJson(text);
      const parsed = JSON.parse(jsonStr);
      const tiro: TiroDecomposition = parsed;
      const completenessScore = typeof parsed.completenessScore === 'number' ? parsed.completenessScore : 0.7;

      const durationMs = Date.now() - startMs;
      const cost = (input_tokens * 15 + output_tokens * 75) / 1_000_000;

      r02Logger.info(`Decomposed "${process.processName}" in ${durationMs}ms, cost=$${cost.toFixed(4)}`);
      r02Logger.metric('call_duration', durationMs, 'ms');
      r02Logger.metric('call_cost', cost, 'USD');
      r02Logger.metric('tokens', input_tokens + output_tokens, 'tokens');

      return {
        traceId: uuidv4(),
        processId: process.processId,
        processName: process.processName,
        documentId: process.documentId,
        tiro,
        completenessScore,
        tokensUsed: { input: input_tokens, output: output_tokens },
      };
    } catch (error) {
      if (attempt < MAX_RETRIES && isRetryableError(error)) {
        r02Logger.warn(`Retryable error for process ${process.processId} (${process.processName}), attempt ${attempt + 1}/${MAX_RETRIES}`, error);
        continue;
      }
      throw error;
    }
  }

  throw new Error(`R02: Exhausted ${MAX_RETRIES} retries for process ${process.processId} (${process.processName})`);
}

export async function runR02Decomposer(processes: ProcessRecord[]): Promise<R02DecompositionResult[]> {
  r02Logger.info(`Starting Round 2: Decomposing ${processes.length} processes into TIRO`);
  const startMs = Date.now();

  const results = await parallelWithLimit(
    processes.map(proc => () => decomposeProcess(proc)),
    CONCURRENCY_LIMIT,
  );

  const decompositions: R02DecompositionResult[] = [];
  const failedIds: string[] = [];
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    if (result.status === 'fulfilled') {
      decompositions.push(result.value);
    } else {
      const failedProc = processes[i];
      failedIds.push(failedProc.processId);
      r02Logger.error(`Process decomposition failed for ${failedProc.processId} (${failedProc.processName})`, result.reason);
    }
  }

  r02Logger.info(`Round 2 complete: ${decompositions.length}/${processes.length} processes decomposed in ${Date.now() - startMs}ms`);
  if (failedIds.length > 0) {
    r02Logger.error(`Round 2 failures: ${failedIds.length} processes failed [${failedIds.join(', ')}]`);
  }

  return decompositions;
}
