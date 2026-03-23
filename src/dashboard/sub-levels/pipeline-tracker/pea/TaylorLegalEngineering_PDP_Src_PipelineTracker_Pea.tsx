// ═══════════════════════════════════════════════════════════════════════════════
// PipelineTrackerPea — Visual round progress bars
// ═══════════════════════════════════════════════════════════════════════════════

import React, { useState, useEffect, useRef } from 'react';

interface RoundState {
  round: number;
  name: string;
  desc: string;
  status: 'pending' | 'in-progress' | 'complete' | 'error';
  itemsTotal: number;
  itemsProcessed: number;
  currentActivity: string;
}

interface PipelineTrackerPeaProps {
  rounds: RoundState[];
}

const STATUS_COLORS: Record<string, string> = {
  pending: '#333',
  'in-progress': '#00aaff',
  complete: '#00ff88',
  error: '#ff4444',
};

const pulseKeyframes = `
@keyframes barPulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.6; }
}
`;

function ElapsedTimer({ active }: { active: boolean }) {
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef(Date.now());

  useEffect(() => {
    if (!active) return;
    startRef.current = Date.now();
    setElapsed(0);
    const interval = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startRef.current) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [active]);

  if (!active) return null;
  return <span style={{ color: '#00aaff', fontSize: '0.75rem', marginLeft: '0.5rem' }}>Running for {elapsed}s</span>;
}

export function PipelineTrackerPea({ rounds }: PipelineTrackerPeaProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '2rem 0' }}>
      <style>{pulseKeyframes}</style>
      <h2 style={{ color: '#fff', fontSize: '1.3rem', marginBottom: '0.5rem' }}>Pipeline Running...</h2>
      {rounds.map(r => {
        const pct = r.itemsTotal > 0 ? Math.round((r.itemsProcessed / r.itemsTotal) * 100) : 0;
        const color = STATUS_COLORS[r.status];
        const isError = r.status === 'error';
        return (
          <div key={r.round} style={{ background: isError ? '#1a0a0a' : '#0d0d15', border: `1px solid ${r.status === 'in-progress' ? color : isError ? '#ff4444' : '#1a1a2e'}`, borderRadius: '12px', padding: '1.25rem', transition: 'all 0.3s' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <span style={{ color: '#fff', fontWeight: 600 }}>
                Round {r.round}: {r.name}
                <ElapsedTimer active={r.status === 'in-progress'} />
              </span>
              <span style={{ color, fontSize: '0.85rem', textTransform: 'uppercase', fontWeight: isError ? 700 : 400 }}>{r.status}</span>
            </div>
            <p style={{ color: isError ? '#ff6666' : '#888', fontSize: '0.85rem', marginBottom: '0.75rem' }}>{r.currentActivity}</p>
            <div style={{ background: '#1a1a2e', borderRadius: '4px', height: '6px', overflow: 'hidden' }}>
              <div style={{
                width: r.status === 'complete' ? '100%' : `${pct}%`,
                height: '100%',
                background: color,
                borderRadius: '4px',
                transition: 'width 0.5s ease',
                ...(r.status === 'in-progress' ? { animation: 'barPulse 1.5s ease-in-out infinite' } : {}),
              }} />
            </div>
            {r.itemsTotal > 0 && (
              <span style={{ color: '#555', fontSize: '0.75rem', marginTop: '0.25rem', display: 'block' }}>{r.itemsProcessed}/{r.itemsTotal} items</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
