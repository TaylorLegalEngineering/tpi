// ═══════════════════════════════════════════════════════════════════════════════
// LobbyPod — State machine: upload → processing → results
// Demo mode: loads pre-computed results from static JSON (no backend needed)
// Live mode: uploads files to backend API, streams SSE progress, fetches results
// ═══════════════════════════════════════════════════════════════════════════════

import React, { useState, useCallback } from 'react';
import type { AppView, PipelineProgress, AnalysisResult } from '../../../types/TaylorLegalEngineering_PDP_Src_Types.js';
import { LobbyPea } from '../pea/TaylorLegalEngineering_PDP_Src_Dashboard_Lobby_Pea.js';
import { createFrontendLogger } from '../../../logger/TaylorLegalEngineering_PDP_Src_Logger.js';

export interface SampleDocument {
  fileName: string;
  type: string;
  content: string;
}

const log = createFrontendLogger('Lobby');

const BASE = import.meta.env.BASE_URL ?? '/tpi/';

const DEMO_ROUNDS: Array<{ round: 1|2|3|4|5|6; roundName: PipelineProgress['roundName']; activity: string; delayMs: number; items: number }> = [
  { round: 1, roundName: 'Extractor',      activity: 'Extracting processes from 5 documents...',       delayMs: 1800, items: 5   },
  { round: 2, roundName: 'Decomposer',     activity: 'Decomposing 175 processes into TIRO components...', delayMs: 3500, items: 175 },
  { round: 3, roundName: 'Cross-Document',  activity: 'Analyzing cross-document relationships...',      delayMs: 1500, items: 1   },
  { round: 4, roundName: 'Creator',         activity: 'Creating TIRO visualizations...',                delayMs: 2500, items: 175 },
  { round: 5, roundName: 'Recommender',     activity: 'Generating automation recommendations...',       delayMs: 3500, items: 175 },
  { round: 6, roundName: 'Evaluator',       activity: 'Evaluating decomposition quality...',            delayMs: 2000, items: 175 },
];

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function LobbyPod() {
  const [view, setView] = useState<AppView>('upload');
  const [progress, setProgress] = useState<PipelineProgress[]>([]);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [sampleDocs, setSampleDocs] = useState<SampleDocument[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  // Demo mode: load pre-computed results from static JSON files
  const handleLoadDemo = useCallback(async () => {
    try {
      setError(null);
      setIsUploading(true);
      setProgress([]);
      log.info('Loading demo: fetching pre-computed results...');

      // Fetch sample documents and demo results in parallel
      const [docsRes, resultsRes] = await Promise.all([
        fetch(`${BASE}sample-documents.json`),
        fetch(`${BASE}demo-results.json`),
      ]);

      if (!docsRes.ok) throw new Error('Failed to load sample documents');
      if (!resultsRes.ok) throw new Error('Failed to load demo results');

      const docs: SampleDocument[] = await docsRes.json();
      const analysisResult: AnalysisResult = await resultsRes.json();

      setSampleDocs(docs);
      setIsUploading(false);
      setView('processing');
      log.info(`Demo data loaded: ${docs.length} documents, ${analysisResult.recommendations.length} processes`);

      // Simulate pipeline progress animation
      for (const r of DEMO_ROUNDS) {
        // Emit in-progress
        setProgress(prev => [...prev, {
          analysisId: analysisResult.analysisId,
          round: r.round,
          roundName: r.roundName,
          status: 'in-progress',
          itemsTotal: r.items,
          itemsProcessed: 0,
          currentActivity: r.activity,
          timestamp: new Date().toISOString(),
        }]);

        await sleep(r.delayMs);

        // Emit complete
        setProgress(prev => [...prev, {
          analysisId: analysisResult.analysisId,
          round: r.round,
          roundName: r.roundName,
          status: 'complete',
          itemsTotal: r.items,
          itemsProcessed: r.items,
          currentActivity: `${r.roundName} complete`,
          timestamp: new Date().toISOString(),
        }]);

        await sleep(300);
      }

      await sleep(500);
      setResult(analysisResult);
      setView('results');
      log.info(`Demo complete: score ${analysisResult.overallAutomationScore}/100`);
    } catch (err) {
      setIsUploading(false);
      setError(String(err));
      setView('upload');
      log.error('Demo load failed', err);
    }
  }, []);

  // Live mode: upload files to backend API
  const handleUpload = useCallback(async (files: File[]) => {
    try {
      setError(null);
      setIsUploading(true);
      setProgress([]);
      log.info(`Uploading ${files.length} documents to backend`);

      const formData = new FormData();
      for (const file of files) {
        formData.append('documents', file);
      }

      const sampleDocsFromFiles: SampleDocument[] = await Promise.all(
        files.map(async (f) => ({
          fileName: f.name,
          type: f.name.toLowerCase().includes('sop') ? 'sop'
            : f.name.toLowerCase().includes('jd') || f.name.toLowerCase().includes('job') ? 'job-description'
            : f.name.toLowerCase().includes('plan') ? 'corporate-plan'
            : f.name.toLowerCase().includes('policy') || f.name.toLowerCase().includes('security') ? 'policy'
            : f.name.toLowerCase().includes('agreement') || f.name.toLowerCase().includes('saas') ? 'contract'
            : 'policy',
          content: await f.text(),
        }))
      );
      setSampleDocs(sampleDocsFromFiles);

      const uploadRes = await fetch('/api/analyze', { method: 'POST', body: formData });
      if (!uploadRes.ok) {
        const errBody = await uploadRes.json().catch(() => ({ error: 'Upload failed' }));
        throw new Error(errBody.error || `Upload failed (${uploadRes.status})`);
      }
      const { analysisId } = await uploadRes.json();
      log.info(`Analysis started: ${analysisId}`);

      setIsUploading(false);
      setView('processing');

      await new Promise<void>((resolve, reject) => {
        const evtSource = new EventSource(`/api/analyze/${analysisId}/stream`);
        evtSource.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'complete') {
              evtSource.close();
              resolve();
            } else if (data.type === 'error') {
              evtSource.close();
              reject(new Error(data.error || 'Pipeline failed'));
            } else {
              setProgress(prev => [...prev, data as PipelineProgress]);
            }
          } catch {
            // ignore parse errors on heartbeats
          }
        };
        evtSource.onerror = () => {
          evtSource.close();
          reject(new Error('Lost connection to pipeline'));
        };
      });

      const resultsRes = await fetch(`/api/analyze/${analysisId}/results`);
      if (!resultsRes.ok) throw new Error('Failed to fetch results');
      const analysisResult: AnalysisResult = await resultsRes.json();

      setResult(analysisResult);
      setView('results');
      log.info(`Analysis complete: score ${analysisResult.overallAutomationScore}/100`);
    } catch (err) {
      setIsUploading(false);
      setError(String(err));
      setView('upload');
      log.error('Analysis failed', err);
    }
  }, []);

  const handleReset = useCallback(() => {
    setView('upload');
    setProgress([]);
    setResult(null);
    setError(null);
  }, []);

  return (
    <LobbyPea
      view={view}
      progress={progress}
      result={result}
      sampleDocuments={sampleDocs}
      error={error}
      isUploading={isUploading}
      onUpload={handleUpload}
      onLoadDemo={handleLoadDemo}
      onReset={handleReset}
    />
  );
}
