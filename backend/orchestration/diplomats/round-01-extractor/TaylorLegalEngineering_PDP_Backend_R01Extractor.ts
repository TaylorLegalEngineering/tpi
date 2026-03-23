// ═══════════════════════════════════════════════════════════════════════════════
// TaylorLegalEngineering_PDP_Backend_R01Extractor.ts
// Round 1: Extract discrete processes from uploaded documents
// Fan-out: 1 call per document (parallel via Promise.allSettled)
// ═══════════════════════════════════════════════════════════════════════════════

import Anthropic from '@anthropic-ai/sdk';
import { v4 as uuidv4 } from 'uuid';
import { buildR01ExtractorPrompt } from '../../../prompt-library/TaylorLegalEngineering_PDP_Backend_PromptLibrary.js';
import { r01Logger } from '../../../logger/TaylorLegalEngineering_PDP_Backend_Logger.js';
import type { UploadedDocument, ProcessRecord, R01ExtractionResult } from '../../../types/TaylorLegalEngineering_PDP_Backend_Types.js';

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

async function extractProcessesFromDocument(document: UploadedDocument): Promise<R01ExtractionResult> {
  r01Logger.info(`Extracting processes from: ${document.fileName} (docId=${document.documentId}, type=${document.documentType})`);

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const startMs = Date.now();
    try {
      if (attempt > 0) {
        r01Logger.warn(`Retry ${attempt}/${MAX_RETRIES} for document ${document.documentId} (${document.fileName})`);
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS * attempt));
      }

      const prompt = buildR01ExtractorPrompt(document);

      const stream = client.messages.stream({
        model: 'claude-opus-4-6',
        max_tokens: 128_000,
        messages: [{ role: 'user', content: prompt }],
      });
      const response = await stream.finalMessage();
      const text = response.content.find(c => c.type === 'text')?.text ?? '';
      const { input_tokens, output_tokens } = response.usage;
      const durationMs = Date.now() - startMs;

      r01Logger.metric('call_duration', durationMs, 'ms');
      const cost = (input_tokens * 15 + output_tokens * 75) / 1_000_000;
      r01Logger.metric('call_cost', cost, 'USD');
      r01Logger.metric('tokens', input_tokens + output_tokens, 'tokens');

      let jsonStr: string;
      try {
        jsonStr = extractJson(text);
      } catch (jsonError) {
        r01Logger.error(`R01 JSON extraction failed for document ${document.documentId} (${document.fileName}). Response preview: ${text.slice(0, 500)}`, jsonError);
        throw jsonError;
      }

      let parsed: { processes: Array<{ processId: string; processName: string; processDescription: string; sourceLocation: string }> };
      try {
        parsed = JSON.parse(jsonStr);
      } catch (parseError) {
        r01Logger.error(`R01 JSON parse failed for document ${document.documentId} (${document.fileName}). Raw JSON preview: ${jsonStr.slice(0, 500)}`, parseError);
        throw parseError;
      }

      const processes: ProcessRecord[] = parsed.processes.map(p => ({
        processId: p.processId,
        documentId: document.documentId,
        processName: p.processName,
        processDescription: p.processDescription,
        sourceLocation: p.sourceLocation,
        sourceText: (p as Record<string, unknown>).sourceText as string ?? '',
        documentType: document.documentType,
        confidence: typeof (p as Record<string, unknown>).confidence === 'number' ? (p as Record<string, unknown>).confidence as number : 0.8,
      }));

      r01Logger.info(`Extracted ${processes.length} processes from ${document.fileName} (docId=${document.documentId}) in ${durationMs}ms, cost=$${cost.toFixed(4)}`);

      return {
        traceId: uuidv4(),
        documentId: document.documentId,
        fileName: document.fileName,
        documentType: document.documentType,
        processes,
        tokensUsed: { input: input_tokens, output: output_tokens },
      };
    } catch (error) {
      if (attempt < MAX_RETRIES && isRetryableError(error)) {
        r01Logger.warn(`Retryable error for document ${document.documentId} (${document.fileName}), attempt ${attempt + 1}/${MAX_RETRIES}`, error);
        continue;
      }
      throw error;
    }
  }

  throw new Error(`R01: Exhausted ${MAX_RETRIES} retries for document ${document.documentId} (${document.fileName})`);
}

export async function runR01Extractor(documents: UploadedDocument[]): Promise<R01ExtractionResult[]> {
  r01Logger.info(`Starting Round 1: Extracting processes from ${documents.length} documents`);
  const startMs = Date.now();

  const results = await parallelWithLimit(
    documents.map(doc => () => extractProcessesFromDocument(doc)),
    CONCURRENCY_LIMIT,
  );

  const extractions: R01ExtractionResult[] = [];
  const failedIds: string[] = [];
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    if (result.status === 'fulfilled') {
      extractions.push(result.value);
    } else {
      const failedDoc = documents[i];
      failedIds.push(failedDoc.documentId);
      r01Logger.error(`Document extraction failed for ${failedDoc.documentId} (${failedDoc.fileName})`, result.reason);
    }
  }

  const totalProcesses = extractions.reduce((sum, e) => sum + e.processes.length, 0);
  r01Logger.info(`Round 1 complete: ${totalProcesses} processes from ${extractions.length}/${documents.length} documents in ${Date.now() - startMs}ms`);
  if (failedIds.length > 0) {
    r01Logger.error(`Round 1 failures: ${failedIds.length} documents failed [${failedIds.join(', ')}]`);
  }

  return extractions;
}
