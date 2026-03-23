// ═══════════════════════════════════════════════════════════════════════════════
// TaylorLegalEngineering_PDP_Backend_R05CrossDocument.ts
// Round 3 (Cross-Document): Analyze relationships across multiple documents
// Single call: 1 API call analyzing all processes across all documents
// ═══════════════════════════════════════════════════════════════════════════════

import Anthropic from '@anthropic-ai/sdk';
import { buildR03CrossDocumentPrompt } from '../../../prompt-library/TaylorLegalEngineering_PDP_Backend_PromptLibrary.js';
import { r03Logger } from '../../../logger/TaylorLegalEngineering_PDP_Backend_Logger.js';
import type { ProcessRecord, R01ExtractionResult, CrossDocumentInsights, CrossDocumentRelationship } from '../../../types/TaylorLegalEngineering_PDP_Backend_Types.js';

const client = new Anthropic({
  timeout: 3_600_000,
  defaultHeaders: {
    'anthropic-beta': 'output-128k-2025-02-19,context-1m-2025-08-07'
  }
});

const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 2_000;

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

export async function runR05CrossDocument(
  allProcesses: ProcessRecord[],
  extractions: R01ExtractionResult[],
): Promise<{ insights: CrossDocumentInsights; tokens: { input: number; output: number } }> {
  const documentNames = extractions.map(e => e.fileName);
  r03Logger.info(`Starting Round 3: Cross-document analysis across ${documentNames.length} documents`);

  const docNameMap = new Map(extractions.map(e => [e.documentId, e.fileName]));
  const processesWithDocs = allProcesses.map(p => ({
    processId: p.processId,
    processName: p.processName,
    documentName: docNameMap.get(p.documentId) ?? 'Unknown',
    description: p.processDescription,
  }));

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const startMs = Date.now();
    try {
      if (attempt > 0) {
        r03Logger.warn(`Retry ${attempt}/${MAX_RETRIES} for cross-document analysis`);
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS * attempt));
      }

      const prompt = buildR03CrossDocumentPrompt(
        JSON.stringify(processesWithDocs, null, 2),
        documentNames,
      );

      const stream = client.messages.stream({
        model: 'claude-opus-4-6',
        max_tokens: 16_384,
        messages: [{ role: 'user', content: prompt }],
      });
      const response = await stream.finalMessage();
      const text = response.content.find(c => c.type === 'text')?.text ?? '';
      const tokens = { input: response.usage.input_tokens, output: response.usage.output_tokens };
      const durationMs = Date.now() - startMs;

      r03Logger.metric('call_duration', durationMs, 'ms');
      const cost = (tokens.input * 15 + tokens.output * 75) / 1_000_000;
      r03Logger.metric('call_cost', cost, 'USD');
      r03Logger.metric('tokens', tokens.input + tokens.output, 'tokens');

      let jsonStr: string;
      try {
        jsonStr = extractJson(text);
      } catch (jsonError) {
        r03Logger.error(`Cross-document JSON extraction failed. Response preview: ${text.slice(0, 500)}`, jsonError);
        throw jsonError;
      }

      let parsed: { relationships: CrossDocumentRelationship[]; summary: string };
      try {
        parsed = JSON.parse(jsonStr);
      } catch (parseError) {
        r03Logger.error(`Cross-document JSON parse failed. Raw JSON preview: ${jsonStr.slice(0, 500)}`, parseError);
        throw parseError;
      }

      const insights: CrossDocumentInsights = {
        relationships: parsed.relationships,
        duplicateCount: parsed.relationships.filter(r => r.type === 'duplicate').length,
        dependencyCount: parsed.relationships.filter(r => r.type === 'dependency').length,
        contradictionCount: parsed.relationships.filter(r => r.type === 'contradiction').length,
        orphanCount: parsed.relationships.filter(r => r.type === 'orphan').length,
        summary: parsed.summary,
      };

      r03Logger.info(`Round 3 complete: ${insights.relationships.length} relationships found (${insights.duplicateCount} dup, ${insights.dependencyCount} dep, ${insights.contradictionCount} contra, ${insights.orphanCount} orphan), ${durationMs}ms, cost=$${cost.toFixed(4)}`);
      return { insights, tokens };
    } catch (error) {
      if (attempt < MAX_RETRIES && isRetryableError(error)) {
        r03Logger.warn(`Retryable error for cross-document analysis, attempt ${attempt + 1}/${MAX_RETRIES}`, error);
        continue;
      }
      throw error;
    }
  }

  throw new Error(`Cross-document analysis: Exhausted ${MAX_RETRIES} retries`);
}
