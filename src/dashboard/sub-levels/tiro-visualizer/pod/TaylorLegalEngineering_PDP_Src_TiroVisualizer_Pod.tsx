// ═══════════════════════════════════════════════════════════════════════════════
// TiroVisualizerPod — Interactive TIRO diagrams per process
// ═══════════════════════════════════════════════════════════════════════════════

import React, { useState } from 'react';
import type { ProcessRecommendation, DepartmentCategory } from '../../../../types/TaylorLegalEngineering_PDP_Src_Types.js';
import { TiroVisualizerPea } from '../pea/TaylorLegalEngineering_PDP_Src_TiroVisualizer_Pea.js';

interface TiroVisualizerPodProps {
  recommendations: ProcessRecommendation[];
}

export function TiroVisualizerPod({ recommendations }: TiroVisualizerPodProps) {
  const [selectedProcessId, setSelectedProcessId] = useState<string | null>(
    recommendations[0]?.processId ?? null
  );

  const selectedRec = recommendations.find(r => r.processId === selectedProcessId) ?? null;

  const grouped = new Map<DepartmentCategory, ProcessRecommendation[]>();
  for (const rec of recommendations) {
    const dept = rec.departmentCategory ?? 'Operations';
    const list = grouped.get(dept) ?? [];
    list.push(rec);
    grouped.set(dept, list);
  }
  const sortedDepts = [...grouped.entries()].sort((a, b) => b[1].length - a[1].length);

  return (
    <TiroVisualizerPea
      recommendations={recommendations}
      selectedRecommendation={selectedRec}
      onSelectProcess={setSelectedProcessId}
      departmentGroups={sortedDepts}
    />
  );
}
