import { spawn } from 'child_process';
import type { AudioDriver, AudioRecordingOptions } from '../types.js';

/**
 * ALSA / FFmpeg Audio Driver for Audio Payphone Guestbook & Video Close-Talk Mic Isolation
 */
export class AlsaAudioDriver implements AudioDriver {
  private activeProcess: ReturnType<typeof spawn> | null = null;

  async init(): Promise<void> {
    console.log('[AlsaAudioDriver] Initializing ALSA & FFmpeg audio subsystem...');
  }

  async playGreeting(filePath: string, outputDevice: string = 'default'): Promise<void> {
    console.log(`[AlsaAudioDriver] Playing greeting audio ${filePath} on device ${outputDevice}`);
    return new Promise((resolve, reject) => {
      // Use aplay for ALSA PCM or ffmpeg for universal audio playback
      this.activeProcess = spawn('aplay', ['-D', outputDevice, filePath]);

      this.activeProcess.on('close', () => {
        this.activeProcess = null;
        resolve();
      });

      this.activeProcess.on('error', (err) => {
        // Fallback to ffmpeg if aplay fails
        console.warn('[AlsaAudioDriver] aplay failed, falling back to ffmpeg playback', err);
        const fallback = spawn('ffmpeg', ['-i', filePath, '-f', 'alsa', outputDevice]);
        fallback.on('close', () => resolve());
      });
    });
  }

  async stopPlayback(): Promise<void> {
    if (this.activeProcess) {
      this.activeProcess.kill('SIGINT');
      this.activeProcess = null;
    }
  }

  async startRecording(options: AudioRecordingOptions): Promise<void> {
    const inputDevice = options.inputDevice || 'default';
    console.log(`[AlsaAudioDriver] Starting audio recording -> ${options.outputPath} on device ${inputDevice}`);

    // FFmpeg pipeline applying noise gate (highpass filter for room rumble + silenceremove)
    const args = [
      '-y',
      '-f', 'alsa',
      '-i', inputDevice,
      '-af', 'highpass=f=80,compand=0.3|0.8:1|-70/-70|-60/-20|-14/-10|0/-3:6/0/-90/0.2',
      '-ac', '1',
      '-ar', (options.sampleRate || 44100).toString(),
      options.outputPath
    ];

    return new Promise((resolve, reject) => {
      this.activeProcess = spawn('ffmpeg', args);

      this.activeProcess.on('error', (err) => reject(err));
      setTimeout(() => resolve(), 200);
    });
  }

  async stopRecording(): Promise<string> {
    if (!this.activeProcess) {
      return '';
    }

    return new Promise((resolve) => {
      this.activeProcess?.on('close', () => {
        this.activeProcess = null;
        resolve('recording_stopped');
      });

      this.activeProcess?.kill('SIGINT');
    });
  }

  async generateWaveformMP4(audioPath: string, overlayPath: string, outputPath: string): Promise<string> {
    console.log(`[AlsaAudioDriver] Rendering visualizer MP4 for ${audioPath}`);
    const args = [
      '-y',
      '-i', audioPath,
      '-filter_complex', 'showwaves=s=1280x720:mode=line:colors=0x0153A4[v]',
      '-map', '[v]',
      '-map', '0:a',
      '-c:v', 'libx264',
      '-c:a', 'aac',
      '-pix_fmt', 'yuv420p',
      outputPath
    ];

    return new Promise((resolve, reject) => {
      const child = spawn('ffmpeg', args);
      child.on('close', (code) => {
        if (code === 0) resolve(outputPath);
        else reject(new Error(`Waveform generation failed code ${code}`));
      });
      child.on('error', (err) => reject(err));
    });
  }
  async generateBeepTone(outputPath: string): Promise<string> {
    console.log(`[AlsaAudioDriver] Generating 1000Hz 500ms sine wave beep -> ${outputPath}`);
    const args = [
      '-y',
      '-f', 'lavfi',
      '-i', 'sine=frequency=1000:duration=0.5',
      outputPath
    ];

    return new Promise((resolve, reject) => {
      const child = spawn('ffmpeg', args);
      child.on('close', (code) => {
        if (code === 0) resolve(outputPath);
        else reject(new Error(`FFmpeg beep generation failed with code ${code}`));
      });
      child.on('error', (err) => reject(err));
    });
  }
}

/**
 * Mock Audio Driver for Local Dev
 */
export class MockAudioDriver implements AudioDriver {
  async init(): Promise<void> {}
  async playGreeting(filePath: string): Promise<void> {
    console.log(`[MockAudioDriver] Playing mock greeting: ${filePath}`);
  }
  async stopPlayback(): Promise<void> {}
  async startRecording(options: AudioRecordingOptions): Promise<void> {
    console.log(`[MockAudioDriver] Starting mock audio recording -> ${options.outputPath}`);
  }
  async stopRecording(): Promise<string> {
    return 'mock_audio_complete';
  }
  async generateWaveformMP4(audioPath: string, overlayPath: string, outputPath: string): Promise<string> {
    return outputPath;
  }
  async generateBeepTone(outputPath: string): Promise<string> {
    return outputPath;
  }
}
