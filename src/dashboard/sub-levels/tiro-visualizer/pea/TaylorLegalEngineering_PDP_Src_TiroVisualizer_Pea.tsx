// ═══════════════════════════════════════════════════════════════════════════════
// TiroVisualizerPea — TIRO diagram with automation color-coding
// ═══════════════════════════════════════════════════════════════════════════════

import React, { useState } from 'react';
import type { ProcessRecommendation, AutomationLevel, ComponentRecommendation, DepartmentCategory, QualityScore } from '../../../../types/TaylorLegalEngineering_PDP_Src_Types.js';

interface TiroVisualizerPeaProps {
  recommendations: ProcessRecommendation[];
  selectedRecommendation: ProcessRecommendation | null;
  onSelectProcess: (id: string) => void;
  departmentGroups: Array<[DepartmentCategory, ProcessRecommendation[]]>;
}

const LEVEL_COLORS: Record<AutomationLevel, string> = {
  'deterministic': '#00ff88',
  'ai': '#ffaa00',
  'human': '#ff4466',
};

const LEVEL_LABELS: Record<AutomationLevel, string> = {
  'deterministic': 'DETERMINISTIC',
  'ai': 'AI',
  'human': 'HUMAN',
};

const DEPT_COLORS: Record<string, string> = {
  Legal: '#ff6b9d', Finance: '#00ff88', HR: '#ffaa00', IT: '#00aaff',
  Operations: '#aa88ff', Procurement: '#ff8844', Executive: '#ff4466',
  Compliance: '#44ffcc', Sales: '#ff44aa', Engineering: '#44aaff',
};

const EFFORT_COLORS: Record<string, string> = {
  low: '#00ff88',
  medium: '#ffaa00',
  high: '#ff4466',
};

const REQUIREMENT_COMPONENTS = new Set(['arbitration', 'definition', 'validation', 'transformation']);

function QualityBadge({ score }: { score?: QualityScore }) {
  if (!score) return null;
  const color = score.confidence === 'high' ? '#00ff88' : score.confidence === 'medium' ? '#ffaa00' : '#ff4466';
  return <span style={{ color, fontSize: '0.6rem', fontWeight: 700 }} title={`Quality: ${score.overall}/100`}>{score.overall}</span>;
}

function scoreColor(score: number): string {
  if (score >= 70) return '#00ff88';
  if (score >= 40) return '#ffaa00';
  return '#ff4466';
}

function TiroNode({ rec }: { rec: ComponentRecommendation }) {
  const [expanded, setExpanded] = useState(false);
  const color = LEVEL_COLORS[rec.level];
  const effortColor = EFFORT_COLORS[rec.estimatedEffort] ?? '#888';
  return (
    <div
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
      style={{ background: '#0d0d15', border: `1px solid ${color}`, borderRadius: '8px', padding: '1rem', minWidth: '180px', cursor: 'pointer', transition: 'all 0.2s' }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
        <span style={{ color: '#fff', fontWeight: 600, fontSize: '0.85rem', textTransform: 'uppercase' }}>{rec.component}</span>
        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
          <span style={{ color: effortColor, fontSize: '0.6rem', fontWeight: 700, background: `${effortColor}15`, padding: '0.1rem 0.4rem', borderRadius: '3px', textTransform: 'uppercase' }}>{rec.estimatedEffort}</span>
          <span style={{ color, fontSize: '0.7rem', fontWeight: 700, background: `${color}15`, padding: '0.15rem 0.5rem', borderRadius: '4px' }}>{LEVEL_LABELS[rec.level]}</span>
        </div>
      </div>
      <p style={{ color: '#aaa', fontSize: '0.8rem', marginBottom: '0.5rem' }}>{rec.componentDescription}</p>
      {expanded && (
        <div style={{ borderTop: '1px solid #1a1a2e', paddingTop: '0.5rem', marginTop: '0.25rem' }}>
          <p style={{ color: '#888', fontSize: '0.75rem', marginBottom: '0.4rem' }}><span style={{ color: '#666', fontWeight: 600 }}>Rationale:</span> {rec.rationale}</p>
          <p style={{ color: '#888', fontSize: '0.75rem' }}><span style={{ color: '#666', fontWeight: 600 }}>Approach:</span> {rec.suggestedApproach}</p>
          {rec.toolsOrTechnologies.length > 0 && (
            <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', marginTop: '0.4rem' }}>
              {rec.toolsOrTechnologies.map(tool => (
                <span key={tool} style={{ color: '#555', fontSize: '0.65rem', background: '#1a1a2e', padding: '0.1rem 0.4rem', borderRadius: '3px' }}>{tool}</span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const responsiveStyles = `
  .tiroLayout { display: flex; gap: 1.5rem; }
  .tiroSidebar { width: 280px; flex-shrink: 0; max-height: 80vh; overflow-y: auto; }
  .tiroDiagram { flex: 1; min-width: 0; }
  @media (max-width: 768px) {
    .tiroLayout { flex-direction: column; gap: 1rem; }
    .tiroSidebar { width: 100%; max-height: 200px; overflow-y: auto; display: flex; flex-wrap: nowrap; overflow-x: auto; gap: 0.5rem; -webkit-overflow-scrolling: touch; }
    .tiroSidebar::-webkit-scrollbar { display: none; }
    .tiroSidebar h3 { display: none; }
    .tiroProcessBtn { min-width: 160px !important; flex-shrink: 0 !important; }
    .tiroDiagram { width: 100%; }
  }
`;

function FlowArrow() {
  return <div style={{ textAlign: 'center', color: '#333', fontSize: '1.2rem' }}>|</div>;
}

export function TiroVisualizerPea({ recommendations, selectedRecommendation, onSelectProcess, departmentGroups }: TiroVisualizerPeaProps) {
  return (
    <div className="tiroLayout">
      <style>{responsiveStyles}</style>
      {/* Process list sidebar — horizontal scroll on mobile */}
      <div className="tiroSidebar">
        <h3 style={{ color: '#888', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '0.75rem' }}>Processes by Department</h3>
        {departmentGroups.map(([dept, procs]) => (
          <div key={dept} style={{ marginBottom: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem', padding: '0.25rem 0' }}>
              <span style={{ color: DEPT_COLORS[dept] ?? '#888', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase' }}>{dept}</span>
              <span style={{ color: '#444', fontSize: '0.65rem' }}>({procs.length})</span>
            </div>
            {procs.map(r => (
              <button
                key={r.processId}
                className="tiroProcessBtn"
                onClick={() => onSelectProcess(r.processId)}
                style={{
                  display: 'block', width: '100%', textAlign: 'left', padding: '0.5rem 0.75rem', marginBottom: '0.15rem',
                  background: r.processId === selectedRecommendation?.processId ? '#1a1a2e' : 'transparent',
                  border: r.processId === selectedRecommendation?.processId ? '1px solid #333' : '1px solid transparent',
                  borderRadius: '6px', cursor: 'pointer', color: '#ddd', fontSize: '0.8rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 500 }}>{r.processName}</span>
                  <QualityBadge score={r.qualityScore} />
                </div>
                <div style={{ color: scoreColor(r.overallAutomationScore), fontSize: '0.7rem', marginTop: '0.15rem' }}>{r.overallAutomationScore}/100</div>
              </button>
            ))}
          </div>
        ))}
      </div>

      {/* TIRO diagram */}
      <div className="tiroDiagram">
        {selectedRecommendation ? (() => {
          const sorted = [...selectedRecommendation.recommendations].sort((a, b) => {
            const order = ['trigger', 'input', 'arbitration', 'definition', 'validation', 'transformation', 'output'];
            return order.indexOf(a.component) - order.indexOf(b.component);
          });
          const preReq = sorted.filter(r => r.component === 'trigger' || r.component === 'input');
          const reqNodes = sorted.filter(r => REQUIREMENT_COMPONENTS.has(r.component));
          const postReq = sorted.filter(r => r.component === 'output');

          return (
            <div>
              <h3 style={{ color: '#fff', fontSize: '1.1rem', marginBottom: '1rem' }}>{selectedRecommendation.processName}</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {/* T and I above the Requirements box */}
                {preReq.map((rec, i) => (
                  <React.Fragment key={rec.component}>
                    <TiroNode rec={rec} />
                    {(i < preReq.length - 1 || reqNodes.length > 0) && <FlowArrow />}
                  </React.Fragment>
                ))}

                {/* Requirements (ADVT) grouped container */}
                {reqNodes.length > 0 && (
                  <div style={{ border: '1px solid #2a2a3e', borderRadius: '12px', padding: '1rem', background: '#08080e' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                      <span style={{ color: '#888', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '1px', fontWeight: 600 }}>Requirements (ADVT)</span>
                      <div style={{ flex: 1, height: '1px', background: '#2a2a3e' }} />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      {reqNodes.map((rec, i) => (
                        <React.Fragment key={rec.component}>
                          <TiroNode rec={rec} />
                          {i < reqNodes.length - 1 && <FlowArrow />}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                )}

                {/* O below the Requirements box */}
                {postReq.length > 0 && (
                  <>
                    <FlowArrow />
                    {postReq.map(rec => (
                      <TiroNode key={rec.component} rec={rec} />
                    ))}
                  </>
                )}
              </div>
            </div>
          );
        })() : (
          <p style={{ color: '#555' }}>Select a process to view its TIRO decomposition</p>
        )}
      </div>
    </div>
  );
}
