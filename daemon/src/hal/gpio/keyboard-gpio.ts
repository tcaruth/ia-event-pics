import { EventEmitter } from 'events';
import readline from 'readline';
import type { InputDriver, InputEvent } from '../types.js';

/**
 * Keyboard & GPIO Input Driver
 * Handles stdin keypresses (dev mode / USB arcade encoder) and optional Linux GPIO pins (production)
 */
export class UniversalInputDriver implements InputDriver {
  private emitter = new EventEmitter();

  async init(): Promise<void> {
    console.log('[UniversalInputDriver] Initializing Input Listener...');

    // Enable keypress listening on stdin if available (Keyboard / USB Arcade Encoder / Stdin)
    if (process.stdin.isTTY) {
      readline.emitKeypressEvents(process.stdin);
      process.stdin.setRawMode(true);

      process.stdin.on('keypress', (str, key) => {
        if (key.ctrl && key.name === 'c') {
          process.exit();
        }

        switch (key.name) {
          case 'space':
          case 'return':
          case 'p':
            console.log('[UniversalInputDriver] Keypress -> picture_trigger');
            this.emitter.emit('picture_trigger');
            break;

          case 'o':
            console.log('[UniversalInputDriver] Keypress -> hook_off (Payphone Off-Hook)');
            this.emitter.emit('hook_off');
            break;

          case 'h':
            console.log('[UniversalInputDriver] Keypress -> hook_on (Payphone On-Hook)');
            this.emitter.emit('hook_on');
            break;

          case 'r':
            console.log('[UniversalInputDriver] Keypress -> print_trigger');
            this.emitter.emit('print_trigger');
            break;
        }
      });
    }
  }

  on(event: InputEvent, listener: () => void): void {
    this.emitter.on(event, listener);
  }

  setLED(ledId: string, state: boolean): void {
    console.log(`[UniversalInputDriver] LED ${ledId} -> ${state ? 'ON' : 'OFF'}`);
  }

  async cleanup(): Promise<void> {
    this.emitter.removeAllListeners();
  }
}
