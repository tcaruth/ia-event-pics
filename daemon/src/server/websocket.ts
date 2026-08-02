import { WebSocketServer, WebSocket } from 'ws';
import type { BoothState } from '../hal/types.js';

export class BoothWebSocketServer {
  private wss: WebSocketServer | null = null;
  private clients: Set<WebSocket> = new Set();
  private currentState: BoothState;

  constructor(initialState: BoothState, port: number = 8080) {
    this.currentState = initialState;

    this.wss = new WebSocketServer({ port }, () => {
      console.log(`[BoothWebSocketServer] IPC Server running on ws://localhost:${port}`);
    });

    this.wss.on('connection', (ws) => {
      console.log('[BoothWebSocketServer] Local Svelte UI Connected via WebSocket');
      this.clients.add(ws);

      // Send initial state immediately upon connection
      ws.send(JSON.stringify({ type: 'STATE_UPDATE', state: this.currentState }));

      ws.on('close', () => {
        this.clients.delete(ws);
      });

      ws.on('message', (message) => {
        try {
          const payload = JSON.parse(message.toString());
          console.log('[BoothWebSocketServer] Incoming message from UI:', payload);
        } catch (e) {
          console.error('[BoothWebSocketServer] Invalid message format from UI');
        }
      });
    });
  }

  updateState(partialState: Partial<BoothState>): void {
    this.currentState = { ...this.currentState, ...partialState };
    const payload = JSON.stringify({ type: 'STATE_UPDATE', state: this.currentState });

    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  getState(): BoothState {
    return this.currentState;
  }

  close(): void {
    this.wss?.close();
  }
}
