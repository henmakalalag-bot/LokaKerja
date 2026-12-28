import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface PresenceEntry {
  clientId: string;
  uid: string;
  name: string;
  initials: string;
  color: string;
  department: string;
  activeCell?: string;
  activeSlide?: number;
  cursorInfo?: string;
  lastSeen: number;
}

interface WSClientMeta {
  clientId: string;
  roomId: string | null;
  presence: PresenceEntry | null;
}

const rooms = new Map<string, Set<WebSocket>>();
const clientMeta = new WeakMap<WebSocket, WSClientMeta>();
const roomStates = new Map<string, Record<string, unknown>>();

function getRoomPresence(roomId: string): PresenceEntry[] {
  const members = rooms.get(roomId);
  if (!members) return [];
  const list: PresenceEntry[] = [];
  members.forEach((sock) => {
    const meta = clientMeta.get(sock);
    if (meta?.presence) list.push(meta.presence);
  });
  return list;
}

function broadcast(roomId: string, payload: Record<string, unknown>, exclude?: WebSocket) {
  const members = rooms.get(roomId);
  if (!members) return;
  const serialized = JSON.stringify(payload);
  members.forEach((sock) => {
    if (sock !== exclude && sock.readyState === WebSocket.OPEN) {
      sock.send(serialized);
    }
  });
}

function leaveCurrentRoom(sock: WebSocket) {
  const meta = clientMeta.get(sock);
  if (!meta || !meta.roomId) return;
  const oldRoom = meta.roomId;
  const set = rooms.get(oldRoom);
  if (set) {
    set.delete(sock);
    if (set.size === 0) {
      rooms.delete(oldRoom);
    } else {
      broadcast(oldRoom, {
        type: 'presence:update',
        roomId: oldRoom,
        users: getRoomPresence(oldRoom),
      });
    }
  }
  meta.roomId = null;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', activeRooms: rooms.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (sock) => {
    const clientId = `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    clientMeta.set(sock, { clientId, roomId: null, presence: null });

    sock.send(JSON.stringify({ type: 'connected', clientId }));

    sock.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const meta = clientMeta.get(sock);
      if (!meta || typeof msg.type !== 'string') return;

      if (msg.type === 'room:join' && typeof msg.roomId === 'string') {
        const roomId = msg.roomId.slice(0, 160);
        leaveCurrentRoom(sock);
        meta.roomId = roomId;
        if (msg.user && typeof msg.user === 'object') {
          const u = msg.user as Record<string, unknown>;
          meta.presence = {
            clientId: meta.clientId,
            uid: String(u.uid || meta.clientId).slice(0, 128),
            name: String(u.name || 'Pengguna').slice(0, 120),
            initials: String(u.initials || 'LK').slice(0, 4),
            color: String(u.color || '#2563EB').slice(0, 20),
            department: String(u.department || 'Produk').slice(0, 40),
            lastSeen: Date.now(),
          };
        }
        if (!rooms.has(roomId)) rooms.set(roomId, new Set());
        rooms.get(roomId)!.add(sock);

        sock.send(
          JSON.stringify({
            type: 'room:state',
            roomId,
            users: getRoomPresence(roomId),
            snapshot: roomStates.get(roomId) || null,
          })
        );
        broadcast(
          roomId,
          {
            type: 'presence:update',
            roomId,
            users: getRoomPresence(roomId),
          },
          sock
        );
      } else if (msg.type === 'room:leave') {
        leaveCurrentRoom(sock);
      } else if (msg.type === 'cursor:move' && meta.roomId && meta.presence) {
        meta.presence = {
          ...meta.presence,
          activeCell: typeof msg.activeCell === 'string' ? msg.activeCell.slice(0, 16) : undefined,
          activeSlide: typeof msg.activeSlide === 'number' ? msg.activeSlide : undefined,
          cursorInfo: typeof msg.cursorInfo === 'string' ? msg.cursorInfo.slice(0, 80) : undefined,
          lastSeen: Date.now(),
        };
        broadcast(
          meta.roomId,
          {
            type: 'presence:update',
            roomId: meta.roomId,
            users: getRoomPresence(meta.roomId),
          },
          sock
        );
      } else if (msg.type === 'doc:delta' && meta.roomId) {
        const delta = msg.delta as Record<string, unknown> | undefined;
        if (!delta) return;
        const prev = roomStates.get(meta.roomId) || {};
        roomStates.set(meta.roomId, { ...prev, ...delta, updatedAt: Date.now() });
        broadcast(
          meta.roomId,
          {
            type: 'doc:delta',
            roomId: meta.roomId,
            senderClientId: meta.clientId,
            senderName: meta.presence?.name || 'Rekan Tim',
            delta,
            timestamp: Date.now(),
          },
          sock
        );
      } else if (msg.type === 'workspace:event') {
        const eventRoom = typeof msg.channel === 'string' ? msg.channel.slice(0, 120) : 'workspace:global';
        broadcast(
          eventRoom,
          {
            type: 'workspace:event',
            channel: eventRoom,
            senderClientId: meta.clientId,
            event: msg.event,
            timestamp: Date.now(),
          },
          sock
        );
      } else if (msg.type === 'chat:message') {
        const dept = typeof msg.department === 'string' ? msg.department.slice(0, 40) : 'Umum';
        const chatRoom = `chat:${dept}`;
        broadcast(
          chatRoom,
          {
            type: 'chat:message',
            department: dept,
            senderClientId: meta.clientId,
            message: msg.message,
          },
          sock
        );
      } else if (msg.type === 'ping') {
        sock.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
      }
    });

    sock.on('close', () => {
      leaveCurrentRoom(sock);
    });

    sock.on('error', () => {
      leaveCurrentRoom(sock);
    });
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    // Vite 8's /@vite/client unconditionally invokes transport.connect(...) even when
    // hmr/ws are false in middlewareMode. Strip that startup call while keeping all exports.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patched = result.code
          .replace(
            /async connect\(handlers\)\s*\{/,
            'async connect() { return;'
          )
          .replace(
            /async disconnect\(\)\s*\{\s*await wsTransport\.disconnect\(\);\s*\}/,
            'async disconnect() {}'
          )
          .replace(
            /send\(data\)\s*\{\s*wsTransport\.send\(data\);\s*\}/,
            'send() {}'
          );
        res.setHeader('Content-Type', 'application/javascript');
        res.setHeader('Cache-Control', 'no-store');
        res.end(patched);
      } catch {
        next();
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`LokaKerja server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
