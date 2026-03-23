// ═══════════════════════════════════════════════════════════════════════════════
// PipelineTrackerPod — Real-time round progress display
// ═══════════════════════════════════════════════════════════════════════════════

import React from 'react';
import type { PipelineProgress } from '../../../../types/TaylorLegalEngineering_PDP_Src_Types.js';
import { PipelineTrackerPea } from '../pea/TaylorLegalEngineering_PDP_Src_PipelineTracker_Pea.js';

interface PipelineTrackerPodProps {
  progress: PipelineProgress[];
}

const ROUNDS = [
  { round: 1 as const, name: 'Extractor' as const, desc: 'Extracting processes from documents' },
  { round: 2 as const, name: 'Decomposer' as const, desc: 'Decomposing processes into TIRO' },
  { round: 3 as const, name: 'Cross-Document' as const, desc: 'Analyzing cross-document relationships' },
  { round: 4 as const, name: 'Creator' as const, desc: 'Creating TIRO visualizations' },
  { round: 5 as const, name: 'Recommender' as const, desc: 'Generating automation recommendations' },
  { round: 6 as const, name: 'Evaluator' as const, desc: 'Evaluating decomposition quality' },
];

export function PipelineTrackerPod({ progress }: PipelineTrackerPodProps) {
  const roundStates = ROUNDS.map(r => {
    const events = progress.filter(p => p.round === r.round);
    const latest = events[events.length - 1];
    return {
      ...r,
      status: latest?.status ?? 'pending' as const,
      itemsTotal: latest?.itemsTotal ?? 0,
      itemsProcessed: latest?.itemsProcessed ?? 0,
      currentActivity: latest?.currentActivity ?? r.desc,
    };
  });

  return <PipelineTrackerPea rounds={roundStates} />;
}
