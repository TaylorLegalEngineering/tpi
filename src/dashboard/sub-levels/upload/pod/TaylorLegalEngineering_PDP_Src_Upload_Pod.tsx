// ═══════════════════════════════════════════════════════════════════════════════
// UploadPod — Drag-drop file upload with document type detection
// ═══════════════════════════════════════════════════════════════════════════════

import React, { useState, useCallback } from 'react';
import { UploadPea } from '../pea/TaylorLegalEngineering_PDP_Src_Upload_Pea.js';

interface UploadPodProps {
  onUpload: (files: File[]) => void;
  onLoadDemo: () => void;
}

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25MB

function dedupeAndValidate(incoming: File[], existing: File[]): File[] {
  const existingNames = new Set(existing.map(f => f.name));
  const accepted: File[] = [];
  for (const file of incoming) {
    if (existingNames.has(file.name)) continue;
    if (file.size > MAX_FILE_SIZE_BYTES) {
      alert(`"${file.name}" exceeds the 25MB size limit and was not added.`);
      continue;
    }
    existingNames.add(file.name);
    accepted.push(file);
  }
  return accepted;
}

export function UploadPod({ onUpload, onLoadDemo }: UploadPodProps) {
  const [files, setFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoadingSamples, setIsLoadingSamples] = useState(false);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = Array.from(e.dataTransfer.files).filter(f =>
      ['.pdf', '.docx', '.txt', '.md'].some(ext => f.name.toLowerCase().endsWith(ext))
    );
    setFiles(prev => [...prev, ...dedupeAndValidate(dropped, prev)]);
  }, []);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const selected = Array.from(e.target.files);
      setFiles(prev => [...prev, ...dedupeAndValidate(selected, prev)]);
    }
  }, []);

  const handleRemove = useCallback((index: number) => {
    setFiles(prev => prev.filter((_, i) => i !== index));
  }, []);

  const handleSubmit = useCallback(() => {
    if (files.length > 0) onUpload(files);
  }, [files, onUpload]);

  const handleLoadSamples = useCallback(() => {
    setIsLoadingSamples(true);
    onLoadDemo();
  }, [onLoadDemo]);

  return (
    <UploadPea
      files={files}
      isDragging={isDragging}
      isLoadingSamples={isLoadingSamples}
      onDrop={handleDrop}
      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
      onDragLeave={() => setIsDragging(false)}
      onFileSelect={handleFileSelect}
      onRemove={handleRemove}
      onSubmit={handleSubmit}
      onLoadSamples={handleLoadSamples}
    />
  );
}
