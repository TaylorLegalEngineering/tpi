// ═══════════════════════════════════════════════════════════════════════════════
// TaylorLegalEngineering_PDP_Backend_Logger.ts
// TIRO Process Intelligence — Tagged Pipeline Logger
// Timestamps, ANSI colors, progress tracking, structured summaries
// ═══════════════════════════════════════════════════════════════════════════════

const C = {
  reset:   '\x1b[0m',
  dim:     '\x1b[2m',
  bold:    '\x1b[1m',
  cyan:    '\x1b[36m',
  yellow:  '\x1b[33m',
  red:     '\x1b[31m',
  magenta: '\x1b[35m',
  green:   '\x1b[32m',
  blue:    '\x1b[34m',
  white:   '\x1b[37m',
};

const ROUND_TAGS: Record<string, string> = {
  'server':       '[TPI:Server]',
  'backautocrat': '[TPI:Backautocrat]',
  'r01':          '[TPI:R01:Extractor]',
  'r02':          '[TPI:R02:Decomposer]',
  'r03':          '[TPI:R03:CrossDoc]',
  'r04':          '[TPI:R04:Creator]',
  'r05':          '[TPI:R05:Recommender]',
  'r06':          '[TPI:R06:Evaluator]',
};

function ts(): string {
  const now = new Date();
  return `${C.dim}${now.toTimeString().slice(0, 8)}.${String(now.getMilliseconds()).padStart(3, '0')}${C.reset}`;
}

export function formatDuration(ms: number): string {
  if (ms < 1_000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1_000).toFixed(1)}s`;
  const m = Math.floor(ms / 60_000);
  const s = Math.round((ms % 60_000) / 1_000);
  return `${m}m ${s}s`;
}

export function formatTokens(tokens: number): string {
  if (tokens < 1_000) return `${tokens}`;
  if (tokens < 1_000_000) return `${(tokens / 1_000).toFixed(1)}K`;
  return `${(tokens / 1_000_000).toFixed(2)}M`;
}

export function formatCost(cost: number): string {
  return `$${cost.toFixed(4)}`;
}

function formatData(data: unknown): string {
  if (data === undefined) return '';
  if (data instanceof Error) return ` ${data.message}`;
  if (typeof data === 'string' || typeof data === 'number') return ` ${data}`;
  try {
    const s = JSON.stringify(data);
    return s.length > 200 ? ` ${s.slice(0, 200)}...` : ` ${s}`;
  } catch {
    return ` [unserializable]`;
  }
}

function createLogger(component: string) {
  const tag = ROUND_TAGS[component] || `[TPI:${component}]`;

  return {
    info: (message: string, data?: unknown) => {
      console.log(`${ts()} ${C.cyan}${tag}${C.reset} ${message}${formatData(data)}`);
    },
    error: (message: string, error?: unknown) => {
      const errDetail = error instanceof Error
        ? ` ${error.message}${error.stack ? '\n' + error.stack.split('\n').slice(1, 3).join('\n') : ''}`
        : (error !== undefined ? ` ${error}` : '');
      console.error(`${ts()} ${C.red}${C.bold}${tag} ERROR:${C.reset} ${message}${errDetail}`);
    },
    warn: (message: string, data?: unknown) => {
      console.warn(`${ts()} ${C.yellow}${tag} WARN:${C.reset} ${message}${formatData(data)}`);
    },
    metric: (label: string, value: number, unit: string) => {
      console.log(`${ts()} ${C.magenta}${tag}${C.reset} ${C.dim}METRIC${C.reset} ${label}=${value}${unit}`);
    },
    progress: (current: number, total: number, label: string) => {
      const pct = total > 0 ? Math.round((current / total) * 100) : 0;
      const filled = Math.floor(pct / 5);
      const bar = `${C.green}${'█'.repeat(filled)}${C.dim}${'░'.repeat(20 - filled)}${C.reset}`;
      console.log(`${ts()} ${C.cyan}${tag}${C.reset} ${bar} ${current}/${total} (${pct}%) ${label}`);
    },
    divider: (label?: string) => {
      if (label) {
        console.log(`\n${ts()} ${C.bold}${C.cyan}${'═'.repeat(16)} ${tag} ${label} ${'═'.repeat(16)}${C.reset}\n`);
      } else {
        console.log(`${C.dim}${'─'.repeat(72)}${C.reset}`);
      }
    },
    summary: (data: Record<string, string | number>) => {
      const maxKeyLen = Math.max(...Object.keys(data).map(k => k.length));
      const lines = Object.entries(data)
        .map(([k, v]) => `  ${C.dim}${k.padEnd(maxKeyLen)}${C.reset}  ${v}`)
        .join('\n');
      console.log(`${ts()} ${C.cyan}${tag}${C.reset} ${C.bold}Summary${C.reset}\n${lines}`);
    },
  };
}

export const serverLogger       = createLogger('server');
export const backautocratLogger = createLogger('backautocrat');
export const r01Logger          = createLogger('r01');
export const r02Logger          = createLogger('r02');
export const r03Logger          = createLogger('r03');
export const r04Logger          = createLogger('r04');
export const r05Logger          = createLogger('r05');
export const r06Logger          = createLogger('r06');
