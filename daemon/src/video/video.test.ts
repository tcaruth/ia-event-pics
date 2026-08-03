import { describe, expect, test } from 'bun:test';
import { VideoController } from './video-controller.js';
import { MockCameraDriver } from '../hal/camera/libcamera.js';
import { MockAudioDriver } from '../hal/audio/alsa.js';

describe('Video Guestbook Controller', () => {
  test('startRecording and stopRecording transition states cleanly', async () => {
    const mockCamera = new MockCameraDriver();
    const mockAudio = new MockAudioDriver();

    const videoController = new VideoController(mockCamera, mockAudio, {
      durationMode: 'set_duration',
      setDurationSeconds: 60,
      submitMode: 'review',
    });

    expect(videoController.getStatus()).toBe('idle');

    await videoController.startRecording('./captures/test_video.mp4');
    expect(videoController.getStatus()).toBe('recording');

    await videoController.stopRecording();
    expect(videoController.getStatus()).toBe('review');

    await videoController.finalizeVideo();
    expect(videoController.getStatus()).toBe('idle');
  });
});
