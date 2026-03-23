// ═══════════════════════════════════════════════════════════════════════════════
// ReportPod — Executive report with summary, metrics, and roadmap
// ═══════════════════════════════════════════════════════════════════════════════

import React from 'react';
import type { AnalysisResult } from '../../../../types/TaylorLegalEngineering_PDP_Src_Types.js';
import { ReportPea } from '../pea/TaylorLegalEngineering_PDP_Src_Report_Pea.js';

interface ReportPodProps {
  result: AnalysisResult;
}

export function ReportPod({ result }: ReportPodProps) {
  return <ReportPea result={result} />;
}
