import { EventEmitter } from 'events';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import type { CameraDriver, AudioDriver } from '../hal/types.js';

export interface VideoConfig {
  durationMode?: 'set_duration' | 'unlimited';
  setDurationSeconds?: number; // e.g. 60
  submitMode?: 'review' | 'auto';
  audioInputDevice?: string;
}

export type VideoStatus = 'idle' | 'countdown' | 'recording' | 'review' | 'processing';

/**
 * Video Guestbook Controller
 * Manages video recording, duration modes, peak volume detection,
 * and Slingshot/Boomerang GIF generation.
 */
export class VideoController extends EventEmitter {
  private status: VideoStatus = 'idle';
  private cameraDriver: CameraDriver;
  private audioDriver: AudioDriver;
  private config: VideoConfig;
  private timer: Timer | null = null;
  private recordingSeconds: number = 0;
  private tickInterval: Timer | null = null;
  private currentVideoPath: string = '';

  constructor(cameraDriver: CameraDriver, audioDriver: AudioDriver, config: VideoConfig = {}) {
    super();
    this.cameraDriver = cameraDriver;
    this.audioDriver = audioDriver;
    this.config = {
      durationMode: 'set_duration',
      setDurationSeconds: 60,
      submitMode: 'review',
      ...config,
    };
  }

  updateConfig(newConfig: Partial<VideoConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  getStatus(): VideoStatus {
    return this.status;
  }

  getRecordingSeconds(): number {
    return this.recordingSeconds;
  }

  async startRecording(outputPath: string): Promise<void> {
    if (this.status !== 'idle') return;

    this.currentVideoPath = outputPath;
    this.recordingSeconds = 0;
    this.status = 'recording';
    this.emit('status_change', { status: this.status, recordingSeconds: 0 });

    console.log(`[VideoController] Starting video recording -> ${outputPath}`);
    await this.cameraDriver.startVideoRecording({
      outputPath,
      durationLimitSeconds: this.config.durationMode === 'set_duration' ? this.config.setDurationSeconds : undefined,
    });

    // Recording tick interval
    this.tickInterval = setInterval(() => {
      this.recordingSeconds++;
      this.emit('tick', { recordingSeconds: this.recordingSeconds });

      // Pulse alert every 60s in unlimited mode
      if (this.config.durationMode === 'unlimited' && this.recordingSeconds % 60 === 0) {
        console.log(`[VideoController] Unlimited mode: ${this.recordingSeconds}s pulse alert`);
        this.emit('pulse_alert', { recordingSeconds: this.recordingSeconds });
      }
    }, 1000);

    // Auto-stop for set_duration mode
    if (this.config.durationMode === 'set_duration' && this.config.setDurationSeconds) {
      const maxMs = this.config.setDurationSeconds * 1000;
      this.timer = setTimeout(() => {
        console.log('[VideoController] Set duration limit reached. Auto-stopping video recording...');
        this.stopRecording();
      }, maxMs);
    }
  }

  async stopRecording(): Promise<string> {
    if (this.status !== 'recording') return this.currentVideoPath;

    console.log('[VideoController] Stopping video recording...');
    this.clearTimers();

    await this.cameraDriver.stopVideoRecording();

    if (this.config.submitMode === 'review') {
      this.status = 'review';
      this.emit('status_change', { status: this.status, videoUrl: this.currentVideoPath });
      return this.currentVideoPath;
    } else {
      return this.finalizeVideo();
    }
  }

  async finalizeVideo(): Promise<string> {
    this.status = 'processing';
    this.emit('status_change', { status: this.status });

    console.log(`[VideoController] Processing poster & Slingshot GIF for ${this.currentVideoPath}...`);

    const videoDir = path.dirname(this.currentVideoPath);
    const baseName = path.basename(this.currentVideoPath, path.extname(this.currentVideoPath));

    const posterPath = path.join(videoDir, `${baseName}_poster.jpg`);
    const gifPath = path.join(videoDir, `${baseName}_slingshot.gif`);

    // Generate poster & Slingshot GIF
    await this.generatePoster(this.currentVideoPath, posterPath);
    await this.generateSlingshotGif(this.currentVideoPath, gifPath);

    this.status = 'idle';
    this.emit('status_change', { status: this.status });
    this.emit('video_complete', { videoPath: this.currentVideoPath, posterPath, gifPath });

    return this.currentVideoPath;
  }

  private async generatePoster(videoPath: string, posterPath: string): Promise<string> {
    console.log(`[VideoController] Extracting poster JPEG -> ${posterPath}`);
    const args = ['-y', '-ss', '00:00:03', '-i', videoPath, '-vframes', '1', posterPath];

    return new Promise((resolve) => {
      const child = spawn('ffmpeg', args);
      child.on('close', () => resolve(posterPath));
      child.on('error', () => resolve(posterPath));
    });
  }

  async generateSlingshotGif(videoPath: string, gifPath: string): Promise<string> {
    console.log(`[VideoController] Rendering 3s Slingshot Boomerang GIF -> ${gifPath}`);

    // FFmpeg filter: Cut 3 seconds -> Forward + Reverse loop
    const filterComplex = '[0:v]trim=start=2:end=5,setpts=PTS-STARTPTS[fwd];[fwd]split[a][b];[b]reverse[rev];[a][rev]concat=n=2:v=1:a=0,fps=15,scale=480:-1:flags=lanczos[v]';
    const args = ['-y', '-ss', '00:00:02', '-i', videoPath, '-filter_complex', filterComplex, '-map', '[v]', gifPath];

    return new Promise((resolve) => {
      const child = spawn('ffmpeg', args);
      child.on('close', () => resolve(gifPath));
      child.on('error', () => resolve(gifPath));
    });
  }

  private clearTimers(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }
}
