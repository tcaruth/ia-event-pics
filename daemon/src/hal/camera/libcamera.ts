import { spawn } from 'child_process';
import type { CameraDriver, CameraOptions, VideoRecordingOptions } from '../types.js';

/**
 * Raspberry Pi HQ Camera Driver utilizing libcamera-still / libcamera-vid
 */
export class LibcameraDriver implements CameraDriver {
  private videoProcess: ReturnType<typeof spawn> | null = null;

  async init(): Promise<void> {
    console.log('[LibcameraDriver] Initializing Raspberry Pi camera subsystem...');
  }

  async capturePhoto(outputPath: string, options?: CameraOptions): Promise<string> {
    const args = [
      '-o', outputPath,
      '--immediate',
      '--nopreview',
    ];

    if (options?.resolution) {
      args.push('--width', options.resolution[0].toString(), '--height', options.resolution[1].toString());
    }

    if (options?.rotation) {
      args.push('--rotation', options.rotation.toString());
    }

    return new Promise((resolve, reject) => {
      console.log(`[LibcameraDriver] Executing libcamera-still ${args.join(' ')}`);
      const child = spawn('libcamera-still', args);

      child.on('close', (code) => {
        if (code === 0) {
          resolve(outputPath);
        } else {
          reject(new Error(`libcamera-still failed with exit code ${code}`));
        }
      });

      child.on('error', (err) => reject(err));
    });
  }

  async startVideoRecording(options: VideoRecordingOptions): Promise<void> {
    const args = [
      '-t', options.durationLimitSeconds ? (options.durationLimitSeconds * 1000).toString() : '0',
      '-o', options.outputPath,
      '--nopreview',
      '--codec', 'libav',
      '--libav-format', 'mp4',
    ];

    if (options.fps) {
      args.push('--framerate', options.fps.toString());
    }

    return new Promise((resolve, reject) => {
      console.log(`[LibcameraDriver] Starting libcamera-vid ${args.join(' ')}`);
      this.videoProcess = spawn('libcamera-vid', args);

      this.videoProcess.on('error', (err) => reject(err));
      // Give process time to spawn
      setTimeout(() => resolve(), 300);
    });
  }

  async stopVideoRecording(): Promise<string> {
    if (!this.videoProcess) {
      throw new Error('No active video process to stop.');
    }

    return new Promise((resolve) => {
      this.videoProcess?.on('close', () => {
        this.videoProcess = null;
        resolve('video_complete');
      });

      this.videoProcess?.kill('SIGINT');
    });
  }

  async cleanup(): Promise<void> {
    if (this.videoProcess) {
      this.videoProcess.kill('SIGKILL');
      this.videoProcess = null;
    }
  }
}

/**
 * Mock Camera Driver for Local Development / Laptop Testing
 */
export class MockCameraDriver implements CameraDriver {
  async init(): Promise<void> {
    console.log('[MockCameraDriver] Initialized Mock Camera.');
  }

  async capturePhoto(outputPath: string): Promise<string> {
    console.log(`[MockCameraDriver] Mock capture saved to ${outputPath}`);
    return outputPath;
  }

  async startVideoRecording(options: VideoRecordingOptions): Promise<void> {
    console.log(`[MockCameraDriver] Mock video recording started -> ${options.outputPath}`);
  }

  async stopVideoRecording(): Promise<string> {
    console.log(`[MockCameraDriver] Mock video recording stopped.`);
    return 'mock_video_complete';
  }

  async cleanup(): Promise<void> {}
}
