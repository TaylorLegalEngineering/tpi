// ═══════════════════════════════════════════════════════════════════════════════
// LobbyPea — Presentation layer, routes to sub-level views
// Search + Input Documents + TIRO Visualizer + Heatmap + Report tabs
// ═══════════════════════════════════════════════════════════════════════════════

import React from 'react';
import type { AppView, PipelineProgress, AnalysisResult, DepartmentCategory, CrossDocumentInsights } from '../../../types/TaylorLegalEngineering_PDP_Src_Types.js';
import type { SampleDocument } from '../pod/TaylorLegalEngineering_PDP_Src_Dashboard_Lobby_Pod.js';
import { UploadPod } from '../../sub-levels/upload/pod/TaylorLegalEngineering_PDP_Src_Upload_Pod.js';
import { PipelineTrackerPod } from '../../sub-levels/pipeline-tracker/pod/TaylorLegalEngineering_PDP_Src_PipelineTracker_Pod.js';
import { TiroVisualizerPod } from '../../sub-levels/tiro-visualizer/pod/TaylorLegalEngineering_PDP_Src_TiroVisualizer_Pod.js';
import { HeatmapPod } from '../../sub-levels/heatmap/pod/TaylorLegalEngineering_PDP_Src_Heatmap_Pod.js';
import { ReportPod } from '../../sub-levels/report/pod/TaylorLegalEngineering_PDP_Src_Report_Pod.js';
import styles from './TaylorLegalEngineering_PDP_Src_Dashboard_Lobby_Pea.module.css';

type ResultTab = 'inputs' | 'visualizer' | 'heatmap' | 'process-map' | 'report';

const TYPE_LABELS: Record<string, string> = {
  contract: 'Contract',
  policy: 'Policy',
  sop: 'SOP',
  'job-description': 'Job Description',
  'corporate-plan': 'Corporate Plan',
};

interface LobbyPeaProps {
  view: AppView;
  progress: PipelineProgress[];
  result: AnalysisResult | null;
  sampleDocuments: SampleDocument[];
  error: string | null;
  isUploading: boolean;
  onUpload: (files: File[]) => void;
  onLoadDemo: () => void;
  onReset: () => void;
}

export function LobbyPea({ view, progress, result, sampleDocuments, error, isUploading, onUpload, onLoadDemo, onReset }: LobbyPeaProps) {
  const [activeTab, setActiveTab] = React.useState<ResultTab>('report');
  const [search, setSearch] = React.useState('');
  const [expandedDoc, setExpandedDoc] = React.useState<string | null>(null);

  const query = search.toLowerCase().trim();

  const filteredRecommendations = result
    ? (query ? result.recommendations.filter(r => r.processName.toLowerCase().includes(query)) : result.recommendations)
    : [];

  const filteredHeatmap = result
    ? (query ? result.heatmapData.filter(h => h.processName.toLowerCase().includes(query) || h.documentName.toLowerCase().includes(query)) : result.heatmapData)
    : [];

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <h1 className={styles.title}>TLE TIRO Process Intelligence</h1>
        <p className={styles.subtitle}>Upload business documents. See every process decomposed into TIRO. Know what to automate.</p>
      </header>

      {error && <div className={styles.error}>{error}</div>}

      {view === 'upload' && (
        <div style={{ background: '#0d0d15', border: '1px solid #1a1a2e', borderRadius: '12px', padding: '1.5rem', marginBottom: '1.5rem' }}>
          <h2 style={{ color: '#fff', fontSize: '1.1rem', fontWeight: 600, marginBottom: '1rem' }}>What is TIRO Process Intelligence?</h2>
          <p style={{ color: '#aaa', lineHeight: 1.7, fontSize: '0.9rem', marginBottom: '1rem' }}>
            TPI decomposes any business document into its fundamental processes using the <span style={{ color: '#00ff88', fontWeight: 600 }}>TIRO pattern</span>:
            every process has a <strong style={{ color: '#ddd' }}>Trigger</strong> (what initiates it),
            <strong style={{ color: '#ddd' }}> Input</strong> (what it consumes),
            <strong style={{ color: '#ddd' }}> Requirements</strong> (Arbitration, Definitions, Validations, Transformations),
            and an <strong style={{ color: '#ddd' }}> Output</strong> (what it produces).
          </p>
          <p style={{ color: '#aaa', lineHeight: 1.7, fontSize: '0.9rem', marginBottom: '1rem' }}>
            Each TIRO component is then classified as <span style={{ color: '#00ff88' }}>deterministic</span> (pure code),
            <span style={{ color: '#ffaa00' }}> AI</span> (requires a model),
            or <span style={{ color: '#ff4466' }}> human</span> (requires human judgment), with specific implementation recommendations.
          </p>
          <div style={{ borderTop: '1px solid #1a1a2e', paddingTop: '1rem' }}>
            <p style={{ color: '#888', fontSize: '0.8rem', lineHeight: 1.6 }}>
              <span style={{ color: '#ff8800', fontWeight: 600 }}>This demo</span> runs pre-computed results from TPI's 6-round AI pipeline
              (Extractor, Decomposer, Cross-Document, Creator, Recommender, Evaluator) across 5 sample business documents:
              a SaaS agreement, information security policy, vendor onboarding SOP, legal operations manager JD, and digital transformation plan.
              Click "Load Sample Documents" below to explore the results.
            </p>
          </div>
        </div>
      )}

      {view === 'upload' && (
        <div style={{ position: 'relative' }}>
          <UploadPod onUpload={onUpload} onLoadDemo={onLoadDemo} />
          {isUploading && (
            <div className={styles.uploading}>Loading demo...</div>
          )}
        </div>
      )}

      {view === 'processing' && <PipelineTrackerPod progress={progress} />}

      {view === 'results' && result && (
        <div className={styles.results}>
          {result.status === 'partial' && (
            <div className={styles.warning}>Some processes could not be analyzed. Results may be incomplete.</div>
          )}
          <div className={styles.scoreBar}>
            <span className={styles.scoreLabel}>Overall Automation Score</span>
            <span className={styles.scoreValue}>{result.overallAutomationScore}/100</span>
            <div className={styles.scoreFill} style={{ width: `${result.overallAutomationScore}%` }} />
          </div>

          {/* Search bar */}
          <div className={styles.searchRow}>
            <input
              type="text"
              className={styles.searchInput}
              placeholder="Search processes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <span className={styles.searchCount}>
                {filteredRecommendations.length} of {result.recommendations.length} processes
              </span>
            )}
          </div>

          <nav className={styles.tabs}>
            <button className={activeTab === 'inputs' ? styles.activeTab : styles.tab} onClick={() => setActiveTab('inputs')}>Input Documents</button>
            <button className={activeTab === 'visualizer' ? styles.activeTab : styles.tab} onClick={() => setActiveTab('visualizer')}>TIRO Visualizer</button>
            <button className={activeTab === 'heatmap' ? styles.activeTab : styles.tab} onClick={() => setActiveTab('heatmap')}>Automation Heatmap</button>
            <button className={activeTab === 'process-map' ? styles.activeTab : styles.tab} onClick={() => setActiveTab('process-map')}>Process Map</button>
            <button className={activeTab === 'report' ? styles.activeTab : styles.tab} onClick={() => setActiveTab('report')}>Executive Report</button>
          </nav>

          {activeTab === 'inputs' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <p style={{ color: '#666', fontSize: '0.8rem' }}>
                5 documents analyzed by the 6-round TPI pipeline (Extractor, Decomposer, Cross-Document, Creator, Recommender, Evaluator)
              </p>
              {sampleDocuments.map(doc => {
                const isExpanded = expandedDoc === doc.fileName;
                return (
                  <div key={doc.fileName} style={{ background: '#0d0d15', border: '1px solid #1a1a2e', borderRadius: '10px', overflow: 'hidden' }}>
                    <button
                      onClick={() => setExpandedDoc(isExpanded ? null : doc.fileName)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '0.75rem', width: '100%', padding: '1rem 1.25rem',
                        background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left',
                      }}
                    >
                      <span style={{ color: '#00ff88', fontSize: '0.65rem', fontWeight: 700, background: '#0a2a1a', padding: '0.2rem 0.5rem', borderRadius: '4px', textTransform: 'uppercase', flexShrink: 0 }}>
                        {TYPE_LABELS[doc.type] || doc.type}
                      </span>
                      <span style={{ color: '#ddd', fontSize: '0.9rem', fontWeight: 500, flex: 1 }}>{doc.fileName}</span>
                      <span style={{ color: '#555', fontSize: '0.75rem' }}>{(doc.content.length / 1024).toFixed(1)} KB</span>
                      <span style={{ color: '#444', fontSize: '1rem', transition: 'transform 0.2s', transform: isExpanded ? 'rotate(90deg)' : 'none' }}>{'>'}</span>
                    </button>
                    {isExpanded && (
                      <div style={{ borderTop: '1px solid #1a1a2e', padding: '1.25rem', maxHeight: '500px', overflowY: 'auto' }}>
                        <pre style={{ color: '#aaa', fontSize: '0.8rem', lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'inherit', margin: 0 }}>
                          {doc.content}
                        </pre>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'visualizer' && <TiroVisualizerPod recommendations={filteredRecommendations} />}
          {activeTab === 'heatmap' && <HeatmapPod heatmapData={filteredHeatmap} />}

          {activeTab === 'process-map' && result.crossDocumentInsights && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div style={{ background: '#0d0d15', border: '1px solid #1a1a2e', borderRadius: '12px', padding: '1.5rem' }}>
                <h3 style={{ color: '#888', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '0.75rem' }}>Cross-Document Summary</h3>
                <p style={{ color: '#ccc', lineHeight: 1.7, fontSize: '0.9rem', whiteSpace: 'pre-wrap' }}>{result.crossDocumentInsights.summary}</p>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem' }}>
                {[
                  { label: 'Duplicates', count: result.crossDocumentInsights.duplicateCount, color: '#ffaa00' },
                  { label: 'Dependencies', count: result.crossDocumentInsights.dependencyCount, color: '#00aaff' },
                  { label: 'Contradictions', count: result.crossDocumentInsights.contradictionCount, color: '#ff4466' },
                  { label: 'Orphans', count: result.crossDocumentInsights.orphanCount, color: '#aa44ff' },
                ].map(stat => (
                  <div key={stat.label} style={{ background: '#0d0d15', border: '1px solid #1a1a2e', borderRadius: '10px', padding: '1rem', textAlign: 'center' }}>
                    <div style={{ color: stat.color, fontSize: '1.5rem', fontWeight: 700 }}>{stat.count}</div>
                    <div style={{ color: '#555', fontSize: '0.75rem', marginTop: '0.25rem', textTransform: 'uppercase' }}>{stat.label}</div>
                  </div>
                ))}
              </div>
              {result.crossDocumentInsights.relationships.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {result.crossDocumentInsights.relationships.map((rel, i) => {
                    const typeColors: Record<string, string> = { duplicate: '#ffaa00', dependency: '#00aaff', contradiction: '#ff4466', orphan: '#aa44ff' };
                    const color = typeColors[rel.type] ?? '#888';
                    return (
                      <div key={i} style={{ background: '#0d0d15', border: `1px solid ${color}33`, borderRadius: '8px', padding: '1rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                          <span style={{ color, fontSize: '0.65rem', fontWeight: 700, background: `${color}15`, padding: '0.15rem 0.5rem', borderRadius: '4px', textTransform: 'uppercase' }}>{rel.type}</span>
                          <span style={{ color: rel.severity === 'high' ? '#ff4466' : rel.severity === 'medium' ? '#ffaa00' : '#888', fontSize: '0.65rem', fontWeight: 700, textTransform: 'uppercase' }}>{rel.severity}</span>
                        </div>
                        <p style={{ color: '#ccc', fontSize: '0.85rem', marginBottom: '0.3rem' }}>{rel.description}</p>
                        <p style={{ color: '#555', fontSize: '0.75rem' }}>
                          {rel.processNames.join(' / ')} ({rel.documentNames.join(', ')})
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'process-map' && !result.crossDocumentInsights && (
            <div style={{ background: '#0d0d15', border: '1px solid #1a1a2e', borderRadius: '12px', padding: '2rem', textAlign: 'center' }}>
              <p style={{ color: '#555', fontSize: '0.9rem' }}>Cross-document analysis requires 2+ documents. Upload multiple documents to see process relationships.</p>
            </div>
          )}

          {activeTab === 'report' && <ReportPod result={result} />}

          <button className={styles.resetBtn} onClick={onReset}>Analyze New Documents</button>
        </div>
      )}
    </div>
  );
}
