import type { CollaboratorPresence } from '../types/workspace';

export type WSMessageHandler = (msg: Record<string, unknown>) => void;

class RealtimeClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private listeners = new Set<WSMessageHandler>();
  private clientId: string | null = null;
  private pendingRoom: {
    roomId: string;
    user: { uid: string; name: string; initials: string; color: string; department: string };
  } | null = null;
  private isConnecting = false;
  private manuallyClosed = false;

  connect() {
    if (typeof window === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    if (this.isConnecting) return;

    this.manuallyClosed = false;
    this.isConnecting = true;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;

    try {
      const sock = new WebSocket(url);
      this.ws = sock;

      sock.onopen = () => {
        this.isConnecting = false;
        if (this.pendingRoom) {
          this.send({
            type: 'room:join',
            roomId: this.pendingRoom.roomId,
            user: this.pendingRoom.user,
          });
        }
      };

      sock.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as Record<string, unknown>;
          if (parsed.type === 'connected' && typeof parsed.clientId === 'string') {
            this.clientId = parsed.clientId;
          }
          this.listeners.forEach((handler) => handler(parsed));
        } catch {
          // Ignore malformed message
        }
      };

      sock.onclose = () => {
        this.isConnecting = false;
        this.ws = null;
        if (!this.manuallyClosed) {
          this.scheduleReconnect();
        }
      };

      sock.onerror = () => {
        this.isConnecting = false;
      };
    } catch {
      this.isConnecting = false;
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 2500);
  }

  disconnect() {
    this.manuallyClosed = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  getClientId(): string | null {
    return this.clientId;
  }

  subscribe(handler: WSMessageHandler): () => void {
    this.listeners.add(handler);
    return () => {
      this.listeners.delete(handler);
    };
  }

  send(payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  joinRoom(
    roomId: string,
    user: { uid: string; name: string; initials: string; color: string; department: string }
  ) {
    this.pendingRoom = { roomId, user };
    this.connect();
    this.send({ type: 'room:join', roomId, user });
  }

  leaveRoom() {
    this.pendingRoom = null;
    this.send({ type: 'room:leave' });
  }

  updateCursor(info: { activeCell?: string; activeSlide?: number; cursorInfo?: string }) {
    this.send({ type: 'cursor:move', ...info });
  }

  sendDelta(delta: Record<string, unknown>) {
    this.send({ type: 'doc:delta', delta });
  }

  sendChatMessage(department: string, message: Record<string, unknown>) {
    this.send({ type: 'chat:message', department, message });
  }
}

export const realtimeClient = new RealtimeClient();

export function parsePresenceList(raw: unknown): CollaboratorPresence[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is CollaboratorPresence => {
    return typeof item === 'object' && item !== null && typeof (item as CollaboratorPresence).name === 'string';
  });
}
