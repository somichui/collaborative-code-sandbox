'use client';

import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';

interface WorkspaceContextType {
  doc: Y.Doc | null;
  awareness: awarenessProtocol.Awareness | null;
  ws: WebSocket | null;
  connected: boolean;
  error: string | null;
}

const WorkspaceContext = createContext<WorkspaceContextType>({
  doc: null,
  awareness: null,
  ws: null,
  connected: false,
  error: null,
});

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;

export function WorkspaceProvider({
  children,
  workspaceId,
  userId,
}: {
  children: React.ReactNode;
  workspaceId: string;
  userId: string;
}) {
  const [doc, setDoc] = useState<Y.Doc | null>(null);
  const [awareness, setAwareness] = useState<awarenessProtocol.Awareness | null>(null);
  const [ws, setWs] = useState<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reconnectTimeout = useRef<NodeJS.Timeout>();

  useEffect(() => {
    if (!workspaceId || !userId) return;

    let socket: WebSocket;
    const yDoc = new Y.Doc();
    const yAwareness = new awarenessProtocol.Awareness(yDoc);

    // Default username for awareness
    yAwareness.setLocalStateField('user', {
      name: `User ${userId.substring(0, 4)}`,
      color: '#' + Math.floor(Math.random()*16777215).toString(16)
    });

    setDoc(yDoc);
    setAwareness(yAwareness);

    const connect = () => {
      // In production, use wss:// and dynamic host
      socket = new WebSocket(`ws://localhost:8080/workspace/${workspaceId}?userId=${userId}`);
      socket.binaryType = 'arraybuffer';

      socket.onopen = () => {
        setConnected(true);
        setError(null);
        
        // Step 1 sync
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_SYNC);
        syncProtocol.writeSyncStep1(encoder, yDoc);
        socket.send(encoding.toUint8Array(encoder));
        
        // Initial awareness
        if (yAwareness.getLocalState() !== null) {
          const awarenessEncoder = encoding.createEncoder();
          encoding.writeVarUint(awarenessEncoder, MESSAGE_AWARENESS);
          encoding.writeVarUint8Array(awarenessEncoder, awarenessProtocol.encodeAwarenessUpdate(yAwareness, [yDoc.clientID]));
          socket.send(encoding.toUint8Array(awarenessEncoder));
        }
      };

      socket.onmessage = (event) => {
        if (event.data instanceof ArrayBuffer) {
          const uint8Msg = new Uint8Array(event.data);
          const decoder = decoding.createDecoder(uint8Msg);
          const messageType = decoding.readVarUint(decoder);

          if (messageType === MESSAGE_SYNC) {
            const encoder = encoding.createEncoder();
            encoding.writeVarUint(encoder, MESSAGE_SYNC);
            syncProtocol.readSyncMessage(decoder, encoder, yDoc, socket);
            if (encoding.length(encoder) > 1) {
              socket.send(encoding.toUint8Array(encoder));
            }
          } else if (messageType === MESSAGE_AWARENESS) {
            awarenessProtocol.applyAwarenessUpdate(yAwareness, decoding.readVarUint8Array(decoder), socket);
          }
        }
        // Text messages (terminal) will be handled by event listeners attached via ws.addEventListener
      };

      socket.onclose = (e) => {
        setConnected(false);
        if (e.code === 1008 || e.code === 1011 || e.code === 1013) {
          setError(e.reason || 'Connection rejected by server');
        } else {
          // Reconnect logic
          reconnectTimeout.current = setTimeout(connect, 3000);
        }
      };

      socket.onerror = () => {
        setConnected(false);
      };

      setWs(socket);
    };

    connect();

    // Listeners for outgoing updates
    const handleUpdate = (update: Uint8Array, origin: any) => {
      if (origin !== socket && socket?.readyState === WebSocket.OPEN) {
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_SYNC);
        syncProtocol.writeUpdate(encoder, update);
        socket.send(encoding.toUint8Array(encoder));
      }
    };
    yDoc.on('update', handleUpdate);

    const handleAwarenessUpdate = ({ added, updated, removed }: any, origin: any) => {
      if (origin !== socket && socket?.readyState === WebSocket.OPEN) {
        const changedClients = added.concat(updated).concat(removed);
        const update = awarenessProtocol.encodeAwarenessUpdate(yAwareness, changedClients);
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(encoder, update);
        socket.send(encoding.toUint8Array(encoder));
      }
    };
    yAwareness.on('update', handleAwarenessUpdate);

    return () => {
      if (reconnectTimeout.current) clearTimeout(reconnectTimeout.current);
      yDoc.off('update', handleUpdate);
      yAwareness.off('update', handleAwarenessUpdate);
      yDoc.destroy();
      yAwareness.destroy();
      if (socket) socket.close();
    };
  }, [workspaceId, userId]);

  return (
    <WorkspaceContext.Provider value={{ doc, awareness, ws, connected, error }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export const useWorkspace = () => useContext(WorkspaceContext);
