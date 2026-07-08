import { WebSocket, WebSocketServer } from 'ws';
import { IncomingMessage } from 'http';
import * as crypto from 'crypto';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { DockerRunner } from '../services/DockerRunner';
import { PrismaClient } from '@prisma/client';
import { Duplex } from 'stream';

const prisma = new PrismaClient();
const dockerRunner = new DockerRunner();

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;
const MAX_CONCURRENT_CONTAINERS = 50;

interface Room {
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  clients: Map<WebSocket, Set<number>>;
  containerId?: string;
  ttyStream?: Duplex;
  saveTimeout?: NodeJS.Timeout;
  fileIds: Set<string>;
}

export class WebSocketController {
  private wss: WebSocketServer;
  private rooms: Map<string, Room> = new Map();

  constructor(server: any) {
    this.wss = new WebSocketServer({ server });
    this.wss.on('connection', this.handleConnection.bind(this));
  }

  public async startupCleanup() {
    console.log('Running startup cleanup...');
    try {
      await dockerRunner.verifyImageExists('codesandbox-base:latest');
      console.log('Image codesandbox-base:latest is ready.');
    } catch (err) {
      console.error('CRITICAL: Failed to verify base image:', err);
      process.exit(1);
    }
    
    console.log('Reaping orphaned containers...');
    const activeSessions = await prisma.activeSession.findMany();
    for (const session of activeSessions) {
      if (session.containerId) {
        await dockerRunner.reapContainer(session.containerId);
      }
    }
    await prisma.activeSession.deleteMany();
    console.log('Startup cleanup complete.');
  }

  private async handleConnection(ws: WebSocket, req: IncomingMessage) {
    const url = new URL(req.url || '/', `http://${req.headers.host}`);
    const workspaceId = url.pathname.split('/').pop();
    const userId = url.searchParams.get('userId'); 

    if (!workspaceId || !userId) {
      ws.close(1008, 'Workspace ID and User ID required');
      return;
    }

    const workspace = await prisma.workspace.findUnique({ 
      where: { id: workspaceId },
      include: { members: true } 
    });
    
    if (!workspace) {
       ws.close(1008, 'Workspace not found');
       return;
    }

    const isMember = workspace.ownerId === userId || workspace.members.some(m => m.userId === userId);
    if (!isMember) {
       ws.close(1008, 'Forbidden: Not a member of this workspace');
       return;
    }

    if (!this.rooms.has(workspaceId) && this.rooms.size >= MAX_CONCURRENT_CONTAINERS) {
       ws.close(1013, 'Sandbox capacity reached. Try again later.');
       return;
    }

    if (!this.rooms.has(workspaceId)) {
      try {
        await this.initializeRoom(workspaceId);
      } catch (err) {
        console.error(`Failed to initialize room ${workspaceId}:`, err);
        this.rooms.delete(workspaceId);
        ws.close(1011, 'Internal Server Error: Failed to spawn sandbox');
        return;
      }
    }
    const room = this.rooms.get(workspaceId)!;
    room.clients.set(ws, new Set());

    ws.binaryType = 'arraybuffer';
    
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(encoder, room.doc);
    ws.send(encoding.toUint8Array(encoder));

    const awarenessStates = awarenessProtocol.encodeAwarenessUpdate(room.awareness, Array.from(room.awareness.getStates().keys()));
    if (awarenessStates.byteLength > 0) {
      const awarenessEncoder = encoding.createEncoder();
      encoding.writeVarUint(awarenessEncoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(awarenessEncoder, awarenessStates);
      ws.send(encoding.toUint8Array(awarenessEncoder));
    }

    ws.on('message', (message: Buffer, isBinary: boolean) => {
      if (isBinary) {
        const uint8Msg = new Uint8Array(message);
        const decoder = decoding.createDecoder(uint8Msg);
        const messageType = decoding.readVarUint(decoder);
        
        if (messageType === MESSAGE_SYNC) {
          const responseEncoder = encoding.createEncoder();
          encoding.writeVarUint(responseEncoder, MESSAGE_SYNC);
          syncProtocol.readSyncMessage(decoder, responseEncoder, room.doc, ws);
          
          if (encoding.length(responseEncoder) > 1) {
             ws.send(encoding.toUint8Array(responseEncoder));
          }
          this.scheduleDocumentSave(workspaceId, room);
        } else if (messageType === MESSAGE_AWARENESS) {
          awarenessProtocol.applyAwarenessUpdate(room.awareness, decoding.readVarUint8Array(decoder), ws);
        }
      } else {
        try {
          const payload = JSON.parse(message.toString());
          if (payload.type === 'terminal:input' && room.ttyStream) {
            console.log('Received terminal input:', JSON.stringify(payload.data));
            room.ttyStream.write(payload.data);
          } else if (payload.type === 'terminal:resize' && room.containerId) {
            dockerRunner.resizeTTY(room.containerId, payload.h, payload.w);
          }
        } catch (err) {
          console.error('Invalid WS text message', err);
        }
      }
    });

    ws.on('close', () => {
      const clientIds = room.clients.get(ws);
      if (clientIds && clientIds.size > 0) {
         awarenessProtocol.removeAwarenessStates(room.awareness, Array.from(clientIds), null);
      }
      room.clients.delete(ws);

      if (room.clients.size === 0) {
        this.handleRoomEmpty(workspaceId);
      }
    });
  }

  private async initializeRoom(workspaceId: string) {
    const doc = new Y.Doc();
    const awareness = new awarenessProtocol.Awareness(doc);
    const fileIds = new Set<string>();
    
    const room: Room = { doc, awareness, clients: new Map(), fileIds };
    this.rooms.set(workspaceId, room);

    doc.on('update', (update: Uint8Array, origin: any) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      this.broadcast(room, origin as WebSocket | null, encoding.toUint8Array(encoder));
    });

    awareness.on('update', ({ added, updated, removed }: any, origin: any) => {
      if (origin && origin instanceof WebSocket) {
         const clientIds = room.clients.get(origin);
         if (clientIds) {
            added.forEach((id: number) => clientIds.add(id));
            updated.forEach((id: number) => clientIds.add(id));
         }
      }

      const changedClients = added.concat(updated).concat(removed);
      if (changedClients.length > 0) {
        const update = awarenessProtocol.encodeAwarenessUpdate(awareness, changedClients);
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(encoder, update);
        this.broadcast(room, null, encoding.toUint8Array(encoder));
      }
    });

    const files = await prisma.file.findMany({ where: { workspaceId } });
    for (const file of files) {
       fileIds.add(file.id);
       const ytext = doc.getText(file.id);
       if (file.content) {
         ytext.insert(0, file.content);
       }
    }

    const containerId = await dockerRunner.createSandbox();
    room.containerId = containerId;
    
    const ttyStream = await dockerRunner.attachTTY(containerId);
    room.ttyStream = ttyStream;

    await prisma.activeSession.create({
      data: {
        workspaceId,
        roomToken: crypto.randomUUID(),
        containerId
      }
    });

    ttyStream.on('data', (data) => {
      const payload = JSON.stringify({
        type: 'terminal:output',
        data: data.toString('utf8')
      });
      room.clients.forEach((_, client) => {
        if (client.readyState === WebSocket.OPEN) {
          client.send(payload, { binary: false });
        }
      });
    });
  }

  private broadcast(room: Room, sender: WebSocket | null, message: Uint8Array) {
    room.clients.forEach((_, client) => {
      if (client !== sender && client.readyState === WebSocket.OPEN) {
        client.send(message, { binary: true });
      }
    });
  }

  private scheduleDocumentSave(workspaceId: string, room: Room) {
    if (room.saveTimeout) clearTimeout(room.saveTimeout);
    
    room.saveTimeout = setTimeout(async () => {
      for (const fileId of room.fileIds) {
         const content = room.doc.getText(fileId).toString();
         await prisma.file.update({
            where: { id: fileId },
            data: { content }
         });
      }
      console.log(`Saved workspace ${workspaceId} state to DB.`);
    }, 5000);
  }

  private async handleRoomEmpty(workspaceId: string) {
    setTimeout(async () => {
      const room = this.rooms.get(workspaceId);
      if (room && room.clients.size === 0) {
        if (room.containerId) {
          await dockerRunner.reapContainer(room.containerId);
          await prisma.activeSession.deleteMany({
            where: { containerId: room.containerId }
          });
        }
        room.doc.destroy();
        room.awareness.destroy();
        this.rooms.delete(workspaceId);
      }
    }, 5 * 60 * 1000);
  }
}
