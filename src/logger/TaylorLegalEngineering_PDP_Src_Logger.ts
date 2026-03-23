// ═══════════════════════════════════════════════════════════════════════════════
// TaylorLegalEngineering_PDP_Src_Logger.ts — Frontend tagged logger
// ═══════════════════════════════════════════════════════════════════════════════

export function createFrontendLogger(component: string) {
  const tag = `[TPI:UI:${component}]`;
  return {
    info: (msg: string, data?: unknown) => console.log(`${tag} ${msg}`, data ?? ''),
    error: (msg: string, err?: unknown) => console.error(`${tag} ${msg}`, err ?? ''),
  };
}
