import { describe, expect, test } from 'bun:test';
import { PayphoneController } from './payphone-controller.js';
import { MockAudioDriver } from '../hal/audio/alsa.js';

describe('Payphone Audio Guestbook Controller', () => {
  test('handleHookOff and handleHookOn transition states cleanly', async () => {
    const mockAudio = new MockAudioDriver();
    const payphone = new PayphoneController(mockAudio, {
      maxRecordingSeconds: 120,
    });

    expect(payphone.getStatus()).toBe('on_hook');

    // Simulate Off-Hook
    const hookOffPromise = payphone.handleHookOff();
    expect(payphone.getStatus()).toBe('playing_greeting');

    await hookOffPromise;
    expect(payphone.getStatus()).toBe('recording');

    // Simulate On-Hook
    const recordedPath = await payphone.handleHookOn();
    expect(payphone.getStatus()).toBe('on_hook');
    expect(recordedPath).toBeDefined();
  });
});
