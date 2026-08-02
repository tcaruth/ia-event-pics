import { describe, expect, test } from 'bun:test';
import { BoothWebSocketServer } from './server/websocket.js';
import type { BoothState } from './hal/types.js';

describe('Daemon IPC & State Machine', () => {
  test('BoothWebSocketServer initializes and broadcasts state updates', () => {
    const initialState: BoothState = {
      mode: 'photo',
      status: 'idle',
      activeEventSlug: 'test-event',
      eventTitle: 'Test Event',
      colors: {
        primary: '#000000',
        secondary: '#ffffff',
        surface: '#111111',
        surfaceText: '#ffffff',
      },
    };

    const server = new BoothWebSocketServer(initialState, 8089);
    expect(server.getState().status).toBe('idle');

    server.updateState({ status: 'countdown' });
    expect(server.getState().status).toBe('countdown');

    server.close();
  });
});
