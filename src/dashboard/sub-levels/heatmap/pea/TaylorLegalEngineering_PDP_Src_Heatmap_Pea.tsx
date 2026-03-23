// ═══════════════════════════════════════════════════════════════════════════════
// HeatmapPea — Color-coded automation grid
// Rows = processes, Cols = TIRO components, Cells = automation level
// ═══════════════════════════════════════════════════════════════════════════════

import React from 'react';
import type { HeatmapEntry, AutomationLevel, DepartmentCategory } from '../../../../types/TaylorLegalEngineering_PDP_Src_Types.js';

interface HeatmapPeaProps {
  entries: HeatmapEntry[];
}

const DEPT_COLORS: Record<string, string> = {
  Legal: '#ff6b9d', Finance: '#00ff88', HR: '#ffaa00', IT: '#00aaff',
  Operations: '#aa88ff', Procurement: '#ff8844', Executive: '#ff4466',
  Compliance: '#44ffcc', Sales: '#44ffaa', Engineering: '#44aaff',
};

const COLORS: Record<AutomationLevel, string> = {
  'deterministic': '#00ff88',
  'ai': '#ffaa00',
  'human': '#ff4466',
};

const BG: Record<AutomationLevel, string> = {
  'deterministic': '#0a2a1a',
  'ai': '#2a2200',
  'human': '#2a0a12',
};

const COLS = ['T', 'I', 'A', 'D', 'V', 'T*', 'O'] as const;
const COL_KEYS: Array<keyof HeatmapEntry> = ['trigger', 'input', 'arbitration', 'definitions', 'validations', 'transformations', 'output'];
const COL_TOOLTIPS: Record<string, string> = {
  'T': 'Trigger: The event or condition that initiates the process',
  'I': 'Input: The data or documents consumed by the process',
  'A': 'Arbitration: Decision-making logic and business rules',
  'D': 'Definitions: Domain terms, glossaries, and reference data',
  'V': 'Validations: Checks, constraints, and quality gates',
  'T*': 'Transformations: Data conversion, formatting, and enrichment',
  'O': 'Output: The deliverable produced by the process',
};

function Cell({ level }: { level: AutomationLevel }) {
  return (
    <td style={{ background: BG[level], padding: '0.5rem', textAlign: 'center', borderRadius: '4px' }}>
      <span style={{ color: COLORS[level], fontSize: '0.7rem', fontWeight: 700 }}>
        {level === 'deterministic' ? 'DET' : level === 'ai' ? 'AI' : 'HUM'}
      </span>
    </td>
  );
}

const hoverRowStyle = `
  .heatmapRow { transition: background 0.15s; }
  .heatmapRow:hover { background: #1a1a2e; }
  .heatmapLegend { display: flex; gap: 1rem; margin-bottom: 1rem; font-size: 0.75rem; }
  @media (max-width: 768px) {
    .heatmapLegend { flex-wrap: wrap; gap: 0.5rem; font-size: 0.65rem; }
  }
`;

export function HeatmapPea({ entries }: HeatmapPeaProps) {
  const grouped = new Map<DepartmentCategory, HeatmapEntry[]>();
  for (const entry of entries) {
    const dept = entry.departmentCategory ?? ('Operations' as DepartmentCategory);
    const list = grouped.get(dept) ?? [];
    list.push(entry);
    grouped.set(dept, list);
  }
  const sortedDepts = [...grouped.entries()].sort((a, b) => b[1].length - a[1].length);

  return (
    <div style={{ overflowX: 'auto' }}>
      <style>{hoverRowStyle}</style>
      <div className="heatmapLegend">
        <span style={{ color: '#00ff88' }}>DET = Deterministic</span>
        <span style={{ color: '#ffaa00' }}>AI = AI Model</span>
        <span style={{ color: '#ff4466' }}>HUM = Human</span>
      </div>
      <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '3px' }}>
        <thead>
          <tr>
            <th style={{ color: '#666', textAlign: 'left', padding: '0.5rem', fontSize: '0.75rem' }}>Process</th>
            <th style={{ color: '#666', textAlign: 'left', padding: '0.5rem', fontSize: '0.75rem' }}>Document</th>
            {COLS.map(c => (
              <th key={c} title={COL_TOOLTIPS[c]} style={{ color: '#888', padding: '0.5rem', fontSize: '0.75rem', textAlign: 'center', cursor: 'help', borderBottom: '1px dashed #333' }}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sortedDepts.map(([dept, deptEntries]) => (
            <React.Fragment key={dept}>
              <tr>
                <td colSpan={9} style={{ padding: '0.75rem 0.5rem 0.25rem', borderTop: '1px solid #1a1a2e' }}>
                  <span style={{ color: DEPT_COLORS[dept] ?? '#888', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{dept}</span>
                  <span style={{ color: '#444', fontSize: '0.65rem', marginLeft: '0.5rem' }}>({deptEntries.length})</span>
                </td>
              </tr>
              {deptEntries.map((entry, i) => (
                <tr key={`${dept}-${i}`} className="heatmapRow">
                  <td title={entry.processName} style={{ color: '#ddd', padding: '0.5rem', fontSize: '0.8rem', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'default', paddingLeft: '1.25rem' }}>{entry.processName}</td>
                  <td title={entry.documentName} style={{ color: '#666', padding: '0.5rem', fontSize: '0.75rem', maxWidth: '150px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'default' }}>{entry.documentName}</td>
                  {COL_KEYS.map(key => <Cell key={key} level={entry[key] as AutomationLevel} />)}
                </tr>
              ))}
            </React.Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
