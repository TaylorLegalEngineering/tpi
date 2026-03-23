// ═══════════════════════════════════════════════════════════════════════════════
// HeatmapPod — Automation heatmap grid
// ═══════════════════════════════════════════════════════════════════════════════

import React from 'react';
import type { HeatmapEntry } from '../../../../types/TaylorLegalEngineering_PDP_Src_Types.js';
import { HeatmapPea } from '../pea/TaylorLegalEngineering_PDP_Src_Heatmap_Pea.js';

interface HeatmapPodProps {
  heatmapData: HeatmapEntry[];
}

export function HeatmapPod({ heatmapData }: HeatmapPodProps) {
  return <HeatmapPea entries={heatmapData} />;
}
