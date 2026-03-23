// ═══════════════════════════════════════════════════════════════════════════════
// ReportPea — Executive summary, document scores, automation roadmap, metrics
// ═══════════════════════════════════════════════════════════════════════════════

import React from 'react';
import type { AnalysisResult, DepartmentCategory } from '../../../../types/TaylorLegalEngineering_PDP_Src_Types.js';

interface ReportPeaProps {
  result: AnalysisResult;
}

const EFFORT_COLORS: Record<string, string> = { low: '#00ff88', medium: '#ffaa00', high: '#ff4466' };

const DEPT_COLORS: Record<string, string> = {
  Legal: '#ff6b9d', Finance: '#00ff88', HR: '#ffaa00', IT: '#00aaff',
  Operations: '#aa88ff', Procurement: '#ff8844', Executive: '#ff4466',
  Compliance: '#44ffcc', Sales: '#44ffaa', Engineering: '#44aaff',
};

const reportResponsive = `
  .reportMetrics { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.75rem; }
  .reportRoadmapRow { display: flex; align-items: center; gap: 1rem; padding: 0.85rem 1.25rem; border-bottom: 1px solid #1a1a2e; }
  @media (max-width: 768px) {
    .reportMetrics { grid-template-columns: repeat(2, 1fr); }
    .reportRoadmapRow { flex-wrap: wrap; gap: 0.5rem; padding: 0.75rem; }
  }
`;

function computeDepartmentBreakdown(result: AnalysisResult): Array<{ dept: DepartmentCategory; count: number; avgScore: number }> {
  const map = new Map<DepartmentCategory, { count: number; totalScore: number }>();
  for (const rec of result.recommendations) {
    const dept = rec.departmentCategory ?? ('Operations' as DepartmentCategory);
    const entry = map.get(dept) ?? { count: 0, totalScore: 0 };
    entry.count++;
    entry.totalScore += rec.overallAutomationScore;
    map.set(dept, entry);
  }
  return [...map.entries()]
    .map(([dept, { count, totalScore }]) => ({ dept, count, avgScore: Math.round(totalScore / count) }))
    .sort((a, b) => b.count - a.count);
}

function computeAutomationDistribution(result: AnalysisResult): { deterministic: number; ai: number; human: number; total: number } {
  let deterministic = 0;
  let ai = 0;
  let human = 0;
  for (const rec of result.recommendations) {
    for (const comp of rec.recommendations) {
      if (comp.level === 'deterministic') deterministic++;
      else if (comp.level === 'ai') ai++;
      else human++;
    }
  }
  return { deterministic, ai, human, total: deterministic + ai + human };
}

export function ReportPea({ result }: ReportPeaProps) {
  const quickWins = result.automationRoadmap.filter(item => item.estimatedEffort === 'low');
  const dist = computeAutomationDistribution(result);
  const deptBreakdown = computeDepartmentBreakdown(result);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      <style>{reportResponsive}</style>
      {/* Partial Failure Warning */}
      {result.errorDetails && result.errorDetails.length > 0 && (
        <div style={{ background: '#2a1500', border: '1px solid #b35c00', borderRadius: '8px', padding: '1rem' }}>
          <div style={{ color: '#ff9933', fontWeight: 600, marginBottom: '0.5rem', fontSize: '0.85rem' }}>Partial Analysis Failures</div>
          <p style={{ color: '#cc8833', fontSize: '0.8rem', marginBottom: '0.5rem' }}>{result.errorDetails.length} component(s) could not be fully analyzed. Results for these items may be incomplete.</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            {result.errorDetails.slice(0, 5).map((detail, i) => (
              <span key={i} style={{ color: '#996633', fontSize: '0.75rem' }}>Round {detail.round}, {detail.itemId}: {detail.error}</span>
            ))}
            {result.errorDetails.length > 5 && (
              <span style={{ color: '#996633', fontSize: '0.75rem' }}>...and {result.errorDetails.length - 5} more</span>
            )}
          </div>
        </div>
      )}

      {/* Executive Summary */}
      <section>
        <h3 style={{ color: '#888', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '0.75rem' }}>Executive Summary</h3>
        <div style={{ background: '#0d0d15', border: '1px solid #1a1a2e', borderRadius: '12px', padding: '1.5rem' }}>
          <p style={{ color: '#ccc', lineHeight: 1.7, fontSize: '0.9rem', whiteSpace: 'pre-wrap' }}>{result.executiveSummary}</p>
        </div>
      </section>

      {/* Cross-Document Findings */}
      {result.crossDocumentInsights && result.crossDocumentInsights.relationships.length > 0 && (
        <section>
          <h3 style={{ color: '#888', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '0.75rem' }}>Cross-Document Findings</h3>
          <div style={{ background: '#0d0d15', border: '1px solid #1a1a2e', borderRadius: '12px', padding: '1.25rem' }}>
            <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem', fontSize: '0.75rem' }}>
              <span style={{ color: '#ffaa00' }}>{result.crossDocumentInsights.duplicateCount} Duplicates</span>
              <span style={{ color: '#00aaff' }}>{result.crossDocumentInsights.dependencyCount} Dependencies</span>
              <span style={{ color: '#ff4466' }}>{result.crossDocumentInsights.contradictionCount} Contradictions</span>
              <span style={{ color: '#aa44ff' }}>{result.crossDocumentInsights.orphanCount} Orphans</span>
            </div>
            {result.crossDocumentInsights.relationships.filter(r => r.severity === 'high').length > 0 && (
              <div style={{ borderTop: '1px solid #1a1a2e', paddingTop: '0.75rem' }}>
                <span style={{ color: '#ff4466', fontSize: '0.75rem', fontWeight: 600 }}>High Severity Findings:</span>
                {result.crossDocumentInsights.relationships.filter(r => r.severity === 'high').map((rel, i) => (
                  <p key={i} style={{ color: '#ccc', fontSize: '0.8rem', marginTop: '0.5rem' }}>{rel.description}</p>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Automation Distribution Bar */}
      {dist.total > 0 && (
        <section>
          <h3 style={{ color: '#888', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '0.75rem' }}>Automation Distribution</h3>
          <div style={{ background: '#0d0d15', border: '1px solid #1a1a2e', borderRadius: '12px', padding: '1.25rem' }}>
            <div style={{ display: 'flex', height: '24px', borderRadius: '4px', overflow: 'hidden', marginBottom: '0.75rem' }}>
              {dist.deterministic > 0 && (
                <div style={{ width: `${(dist.deterministic / dist.total) * 100}%`, background: '#00ff88', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ color: '#0a0a0f', fontSize: '0.65rem', fontWeight: 700 }}>{dist.deterministic}</span>
                </div>
              )}
              {dist.ai > 0 && (
                <div style={{ width: `${(dist.ai / dist.total) * 100}%`, background: '#ffaa00', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ color: '#0a0a0f', fontSize: '0.65rem', fontWeight: 700 }}>{dist.ai}</span>
                </div>
              )}
              {dist.human > 0 && (
                <div style={{ width: `${(dist.human / dist.total) * 100}%`, background: '#ff4466', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ color: '#0a0a0f', fontSize: '0.65rem', fontWeight: 700 }}>{dist.human}</span>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: '1.5rem', fontSize: '0.75rem' }}>
              <span style={{ color: '#00ff88' }}>Deterministic: {dist.deterministic}</span>
              <span style={{ color: '#ffaa00' }}>AI: {dist.ai}</span>
              <span style={{ color: '#ff4466' }}>Human: {dist.human}</span>
            </div>
          </div>
        </section>
      )}

      {/* Document Scores */}
      <section>
        <h3 style={{ color: '#888', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '0.75rem' }}>Documents Analyzed</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '0.75rem' }}>
          {result.documents.map(doc => (
            <div key={doc.documentId} style={{ background: '#0d0d15', border: '1px solid #1a1a2e', borderRadius: '10px', padding: '1rem' }}>
              <div style={{ color: '#ddd', fontWeight: 500, marginBottom: '0.5rem', fontSize: '0.9rem' }}>{doc.fileName}</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                <span style={{ color: '#666' }}>{doc.processCount} processes</span>
                <span style={{ color: '#00ff88', fontWeight: 600 }}>{doc.automationScore}/100</span>
              </div>
              <div style={{ color: '#444', fontSize: '0.75rem', marginTop: '0.25rem', textTransform: 'capitalize' }}>{doc.documentType.replace('-', ' ')}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Department Breakdown */}
      {deptBreakdown.length > 0 && (
        <section>
          <h3 style={{ color: '#888', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '0.75rem' }}>Process Ownership by Department</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '0.75rem' }}>
            {deptBreakdown.map(({ dept, count, avgScore }) => (
              <div key={dept} style={{ background: '#0d0d15', border: `1px solid ${DEPT_COLORS[dept] ?? '#1a1a2e'}33`, borderRadius: '10px', padding: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <span style={{ color: DEPT_COLORS[dept] ?? '#888', fontWeight: 600, fontSize: '0.85rem' }}>{dept}</span>
                  <span style={{ color: '#00ff88', fontWeight: 600, fontSize: '0.8rem' }}>{avgScore}/100</span>
                </div>
                <div style={{ color: '#555', fontSize: '0.75rem' }}>{count} process{count !== 1 ? 'es' : ''}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Quick Wins */}
      {quickWins.length > 0 && (
        <section>
          <h3 style={{ color: '#888', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '0.75rem' }}>Quick Wins</h3>
          <div style={{ background: '#0a1a12', border: '1px solid #00ff8833', borderRadius: '12px', padding: '1.25rem' }}>
            <p style={{ color: '#00cc66', fontSize: '0.8rem', marginBottom: '0.75rem' }}>
              {quickWins.length} low-effort item{quickWins.length !== 1 ? 's' : ''} ready for immediate automation:
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {quickWins.map((item, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.5rem 0', borderBottom: i < quickWins.length - 1 ? '1px solid #1a2a1e' : 'none' }}>
                  <span style={{ color: '#00ff88', fontSize: '0.85rem', fontWeight: 600 }}>#{item.priority}</span>
                  <span style={{ color: '#ddd', flex: 1, fontSize: '0.85rem' }}>{item.processName} &middot; <span style={{ color: '#aaa' }}>{item.component}</span></span>
                  <span style={{ color: '#888', fontSize: '0.75rem' }}>{item.recommendation}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Automation Roadmap */}
      <section>
        <h3 style={{ color: '#888', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '0.75rem' }}>Automation Roadmap (by effort)</h3>
        <div style={{ background: '#0d0d15', border: '1px solid #1a1a2e', borderRadius: '12px', overflow: 'hidden' }}>
          {result.automationRoadmap.slice(0, 15).map((item, i) => (
            <div key={i} className="reportRoadmapRow">
              <span style={{ color: '#444', fontSize: '0.75rem', minWidth: '2rem' }}>#{item.priority}</span>
              <span style={{ color: '#ddd', flex: 1, fontSize: '0.85rem' }}>{item.processName} &middot; <span style={{ color: '#888' }}>{item.component}</span></span>
              <span style={{ color: EFFORT_COLORS[item.estimatedEffort], fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', background: `${EFFORT_COLORS[item.estimatedEffort]}15`, padding: '0.15rem 0.5rem', borderRadius: '4px' }}>{item.estimatedEffort}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Metrics */}
      <section>
        <h3 style={{ color: '#888', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '0.75rem' }}>Analysis Metrics</h3>
        <div className="reportMetrics">
          {[
            { label: 'Documents', value: result.metrics.totalDocuments },
            { label: 'Processes', value: result.metrics.totalProcesses },
            { label: 'Cost', value: `$${result.metrics.totalCost.toFixed(2)}` },
            { label: 'Duration', value: `${(result.metrics.durationMs / 1000).toFixed(0)}s` },
          ].map(m => (
            <div key={m.label} style={{ background: '#0d0d15', border: '1px solid #1a1a2e', borderRadius: '10px', padding: '1rem', textAlign: 'center' }}>
              <div style={{ color: '#00ff88', fontSize: '1.5rem', fontWeight: 700 }}>{m.value}</div>
              <div style={{ color: '#555', fontSize: '0.75rem', marginTop: '0.25rem', textTransform: 'uppercase' }}>{m.label}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
