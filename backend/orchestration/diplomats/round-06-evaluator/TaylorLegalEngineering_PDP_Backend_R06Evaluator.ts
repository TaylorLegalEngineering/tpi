// ═══════════════════════════════════════════════════════════════════════════════
// TaylorLegalEngineering_PDP_Backend_R06Evaluator.ts
// Round 6 (Evaluator): Evaluate quality of TIRO decompositions and recommendations
// Fan-out: 1 call per process (parallel via parallelWithLimit)
// ═══════════════════════════════════════════════════════════════════════════════

import Anthropic from '@anthropic-ai/sdk';
import { buildR06EvaluatorPrompt } from '../../../prompt-library/TaylorLegalEngineering_PDP_Backend_PromptLibrary.js';
import { r06Logger } from '../../../logger/TaylorLegalEngineering_PDP_Backend_Logger.js';
import type { R04RecommenderResult, R02DecompositionResult, QualityScore } from '../../../types/TaylorLegalEngineering_PDP_Backend_Types.js';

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

async function evaluateProcess(
  rec: R04RecommenderResult,
  decomp: R02DecompositionResult,
): Promise<{ processId: string; score: QualityScore; tokens: { input: number; output: number } }> {
  r06Logger.info(`Evaluating: ${rec.processName} (processId=${rec.processId})`);

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const startMs = Date.now();
    try {
      if (attempt > 0) {
        r06Logger.warn(`Retry ${attempt}/${MAX_RETRIES} for process ${rec.processId} (${rec.processName})`);
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS * attempt));
      }

      const prompt = buildR06EvaluatorPrompt(
        rec.processName,
        JSON.stringify(decomp.tiro, null, 2),
        JSON.stringify(rec.recommendation.recommendations, null, 2),
      );

      const stream = client.messages.stream({
        model: 'claude-opus-4-6',
        max_tokens: 4_096,
        messages: [{ role: 'user', content: prompt }],
      });
      const response = await stream.finalMessage();
      const text = response.content.find(c => c.type === 'text')?.text ?? '';
      const { input_tokens, output_tokens } = response.usage;
      const durationMs = Date.now() - startMs;

      r06Logger.metric('call_duration', durationMs, 'ms');
      const cost = (input_tokens * 15 + output_tokens * 75) / 1_000_000;
      r06Logger.metric('call_cost', cost, 'USD');
      r06Logger.metric('tokens', input_tokens + output_tokens, 'tokens');

      let jsonStr: string;
      try {
        jsonStr = extractJson(text);
      } catch (jsonError) {
        r06Logger.error(`R06 JSON extraction failed for process ${rec.processId} (${rec.processName}). Response preview: ${text.slice(0, 500)}`, jsonError);
        throw jsonError;
      }

      let parsed: QualityScore;
      try {
        parsed = JSON.parse(jsonStr);
      } catch (parseError) {
        r06Logger.error(`R06 JSON parse failed for process ${rec.processId} (${rec.processName}). Raw JSON preview: ${jsonStr.slice(0, 500)}`, parseError);
        throw parseError;
      }

      r06Logger.info(`Evaluated "${rec.processName}" (processId=${rec.processId}): overall=${parsed.overall}, confidence=${parsed.confidence}, ${durationMs}ms, cost=$${cost.toFixed(4)}`);

      return {
        processId: rec.processId,
        score: parsed,
        tokens: { input: input_tokens, output: output_tokens },
      };
    } catch (error) {
      if (attempt < MAX_RETRIES && isRetryableError(error)) {
        r06Logger.warn(`Retryable error for process ${rec.processId} (${rec.processName}), attempt ${attempt + 1}/${MAX_RETRIES}`, error);
        continue;
      }
      throw error;
    }
  }

  throw new Error(`R06: Exhausted ${MAX_RETRIES} retries for process ${rec.processId} (${rec.processName})`);
}

export async function runR06Evaluator(
  recommenderResults: R04RecommenderResult[],
  decompositions: R02DecompositionResult[],
): Promise<{ scores: Map<string, QualityScore>; tokens: { input: number; output: number } }> {
  r06Logger.info(`Starting Round 6: Evaluating ${recommenderResults.length} process decompositions`);
  const startMs = Date.now();

  const decompMap = new Map(decompositions.map(d => [d.processId, d]));

  const callInputs = recommenderResults.flatMap(rec => {
    const decomp = decompMap.get(rec.processId);
    return decomp ? [{ rec, decomp }] : [];
  });

  const results = await parallelWithLimit(
    callInputs.map(({ rec, decomp }) => () => evaluateProcess(rec, decomp)),
    CONCURRENCY_LIMIT,
  );

  const scores = new Map<string, QualityScore>();
  let totalTokens = { input: 0, output: 0 };
  const failedIds: string[] = [];

  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    if (result.status === 'fulfilled') {
      scores.set(result.value.processId, result.value.score);
      totalTokens.input += result.value.tokens.input;
      totalTokens.output += result.value.tokens.output;
    } else {
      const failedRec = callInputs[i].rec;
      failedIds.push(failedRec.processId);
      r06Logger.error(`Evaluation failed for ${failedRec.processId} (${failedRec.processName})`, result.reason);
    }
  }

  r06Logger.info(`Round 6 complete: ${scores.size}/${recommenderResults.length} processes evaluated in ${Date.now() - startMs}ms`);
  if (failedIds.length > 0) {
    r06Logger.error(`Round 6 failures: ${failedIds.length} processes failed [${failedIds.join(', ')}]`);
  }

  return { scores, tokens: totalTokens };
}
