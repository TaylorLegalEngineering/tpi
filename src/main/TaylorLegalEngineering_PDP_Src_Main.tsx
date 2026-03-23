// ═══════════════════════════════════════════════════════════════════════════════
// TaylorLegalEngineering_PDP_Src_Main.tsx — App entry point
// ═══════════════════════════════════════════════════════════════════════════════

import React from 'react';
import ReactDOM from 'react-dom/client';
import { LobbyPod } from '../dashboard/lobby/pod/TaylorLegalEngineering_PDP_Src_Dashboard_Lobby_Pod.js';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LobbyPod />
  </React.StrictMode>
);
