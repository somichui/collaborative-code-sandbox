'use client';

import React, { useEffect, useRef } from 'react';
import { Terminal } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import 'xterm/css/xterm.css';
import { useWorkspace } from '../providers/WorkspaceProvider';

export function TerminalPane() {
  const terminalRef = useRef<HTMLDivElement>(null);
  const { ws, connected } = useWorkspace();
  const xtermRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);

  useEffect(() => {
    if (!terminalRef.current) return;

    const term = new Terminal({
      theme: {
        background: '#1e1e1e',
        foreground: '#d4d4d4',
        cursor: '#ffffff',
      },
      fontFamily: 'Menlo, Monaco, "Courier New", monospace',
      fontSize: 14,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(terminalRef.current);
    setTimeout(() => {
      try {
        fitAddon.fit();
      } catch (e) {
        console.warn('initial fit failed', e);
      }
    }, 50);

    xtermRef.current = term;
    fitAddonRef.current = fitAddon;

    const handleResize = () => {
      try {
        fitAddon.fit();
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: 'terminal:resize',
            h: term.rows,
            w: term.cols,
          }));
        }
      } catch (e) {
        console.warn('resize fit failed', e);
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      term.dispose();
    };
  }, []);

  useEffect(() => {
    if (!ws || !xtermRef.current) return;

    const term = xtermRef.current;

    const disposable = term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'terminal:input', data }));
      }
    });

    const handleMessage = (event: MessageEvent) => {
      if (typeof event.data === 'string') {
        try {
          const payload = JSON.parse(event.data);
          if (payload.type === 'terminal:output') {
            term.write(payload.data);
          }
        } catch (e) {
          // Ignore parse errors from non-terminal messages
        }
      }
    };

    ws.addEventListener('message', handleMessage);

    // Initial resize sync
    if (ws.readyState === WebSocket.OPEN && fitAddonRef.current) {
      ws.send(JSON.stringify({
        type: 'terminal:resize',
        h: term.rows,
        w: term.cols,
      }));
    }

    return () => {
      disposable.dispose();
      ws.removeEventListener('message', handleMessage);
    };
  }, [ws]);

  return (
    <div className="w-full h-full flex flex-col bg-[#1e1e1e] border-t border-gray-700">
      <div className="flex items-center px-4 py-2 bg-gray-800 text-xs font-semibold text-gray-400 select-none">
        TERMINAL
        {!connected && <span className="ml-3 text-red-400">Disconnected</span>}
      </div>
      <div className="flex-1 overflow-hidden p-2" ref={terminalRef} />
    </div>
  );
}
