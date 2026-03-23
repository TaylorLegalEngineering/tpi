// ═══════════════════════════════════════════════════════════════════════════════
// UploadPea — Drag-drop zone presentation
// ═══════════════════════════════════════════════════════════════════════════════

import React from 'react';
import styles from './TaylorLegalEngineering_PDP_Src_Upload_Pea.module.css';

interface UploadPeaProps {
  files: File[];
  isDragging: boolean;
  isLoadingSamples: boolean;
  onDrop: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemove: (index: number) => void;
  onSubmit: () => void;
  onLoadSamples: () => void;
}

const SUPPORTED = '.pdf, .docx, .txt, .md';
const DOC_ICONS: Record<string, string> = { '.pdf': 'PDF', '.docx': 'DOCX', '.txt': 'TXT', '.md': 'MD' };

function getExt(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot).toLowerCase() : '';
}

export function UploadPea({ files, isDragging, isLoadingSamples, onDrop, onDragOver, onDragLeave, onFileSelect, onRemove, onSubmit, onLoadSamples }: UploadPeaProps) {
  return (
    <div className={styles.wrapper}>
      <div
        className={`${styles.dropzone} ${isDragging ? styles.dragging : ''}`}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
      >
        <div className={styles.dropContent}>
          <div className={styles.dropIcon}>+</div>
          <p className={styles.dropText}>See TPI in action</p>
          <p className={styles.dropHint}>Load 5 sample business documents: a SaaS agreement, security policy, vendor onboarding SOP, legal ops manager JD, and digital transformation plan</p>
          <p className={styles.dropFormats}>TPI decomposes every process into TIRO primitives and recommends what to automate</p>
          <div className={styles.btnRow}>
            <button className={styles.sampleBtn} onClick={onLoadSamples} disabled={isLoadingSamples}>
              {isLoadingSamples ? 'Loading...' : 'Load Sample Documents'}
            </button>
          </div>
        </div>
      </div>

      {files.length > 0 && (
        <div className={styles.fileList}>
          <h3 className={styles.fileListTitle}>{files.length} document{files.length > 1 ? 's' : ''} ready</h3>
          {files.map((f, i) => (
            <div key={i} className={styles.fileItem}>
              <span className={styles.fileIcon}>{DOC_ICONS[getExt(f.name)] || 'FILE'}</span>
              <span className={styles.fileName}>{f.name}</span>
              <span className={styles.fileSize}>{(f.size / 1024).toFixed(0)} KB</span>
              <button className={styles.removeBtn} onClick={() => onRemove(i)}>x</button>
            </div>
          ))}
          <button className={styles.analyzeBtn} onClick={onSubmit}>
            Decompose {files.length} Document{files.length > 1 ? 's' : ''}
          </button>
        </div>
      )}
    </div>
  );
}
