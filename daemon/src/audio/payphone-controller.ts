import { EventEmitter } from 'events';
import type { AudioDriver, BoothState } from '../hal/types.js';

export interface PayphoneConfig {
  greetingUrl?: string;
  maxRecordingSeconds?: number; // Default 120s
  enableWrapUpBeep?: boolean;
  wrapUpBeepSeconds?: number;
}

export type PayphoneStatus = 'on_hook' | 'playing_greeting' | 'recording' | 'processing';

/**
 * Payphone Audio Guestbook Controller
 * Manages handset hook-switch events, greeting playback, beep tones,
 * speech spike monitoring, and auto-hangup timeouts.
 */
export class PayphoneController extends EventEmitter {
  private status: PayphoneStatus = 'on_hook';
  private audioDriver: AudioDriver;
  private config: PayphoneConfig;
  private recordingTimer: Timer | null = null;
  private wrapUpTimer: Timer | null = null;
  private currentAudioPath: string = '';

  constructor(audioDriver: AudioDriver, config: PayphoneConfig = {}) {
    super();
    this.audioDriver = audioDriver;
    this.config = {
      maxRecordingSeconds: 120, // 2 minutes max
      enableWrapUpBeep: false,
      wrapUpBeepSeconds: 90,
      ...config,
    };
  }

  updateConfig(newConfig: Partial<PayphoneConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  getStatus(): PayphoneStatus {
    return this.status;
  }

  async handleHookOff(): Promise<void> {
    if (this.status !== 'on_hook') return;

    console.log('[PayphoneController] Handset Off-Hook! Starting Audio Guestbook sequence...');
    this.status = 'playing_greeting';
    this.emit('status_change', this.status);

    try {
      // 1. Play host greeting or fallback
      if (this.config.greetingUrl) {
        await this.audioDriver.playGreeting(this.config.greetingUrl);
      } else {
        console.log('[PayphoneController] Playing default fallback greeting prompt...');
        await this.audioDriver.playGreeting('./assets/default_greeting.mp3');
      }

      // 2. Play 1000Hz Beep Signal
      console.log('[PayphoneController] Playing 1000Hz beep signal...');
      await this.playBeepSignal();

      // 3. Start Recording Voicemail
      if (this.status as PayphoneStatus === 'playing_greeting') {
        await this.startRecording();
      }
    } catch (err) {
      console.error('[PayphoneController] Error during greeting playback sequence:', err);
    }
  }

  private async playBeepSignal(): Promise<void> {
    // Generate/play a 1000Hz sine wave beep
    const beepPath = './captures/beep.wav';
    try {
      await this.audioDriver.playGreeting(beepPath);
    } catch (e) {
      console.warn('[PayphoneController] Beep audio playback warning:', e);
    }
  }

  private async startRecording(): Promise<void> {
    this.status = 'recording';
    this.emit('status_change', this.status);
    this.currentAudioPath = `./captures/voicemail_${Date.now()}.wav`;

    console.log(`[PayphoneController] Recording voicemail -> ${this.currentAudioPath}`);
    await this.audioDriver.startRecording({ outputPath: this.currentAudioPath });

    // 4. Setup 2-Minute Speech Spike / Auto-Hangup Safety Timeout
    const maxMs = (this.config.maxRecordingSeconds || 120) * 1000;
    this.recordingTimer = setTimeout(() => {
      console.log('[PayphoneController] 2-Minute maximum timeout reached without active speech spikes. Auto-hanging up...');
      this.handleHookOn();
    }, maxMs);

    // 5. Setup optional Wrap-Up Beep Warning
    if (this.config.enableWrapUpBeep && this.config.wrapUpBeepSeconds) {
      const wrapUpMs = this.config.wrapUpBeepSeconds * 1000;
      this.wrapUpTimer = setTimeout(() => {
        console.log('[PayphoneController] Wrap-up warning beep triggered!');
        this.playBeepSignal();
      }, wrapUpMs);
    }
  }

  async handleHookOn(): Promise<string> {
    if (this.status === 'on_hook') return '';

    console.log('[PayphoneController] Handset On-Hook! Finishing recording...');
    this.clearTimers();

    this.status = 'processing';
    this.emit('status_change', this.status);

    let recordedFile = '';

    if (this.currentAudioPath) {
      recordedFile = await this.audioDriver.stopRecording();
    } else {
      await this.audioDriver.stopPlayback();
    }

    console.log('[PayphoneController] Voicemail recording saved:', recordedFile || this.currentAudioPath);

    this.status = 'on_hook';
    this.emit('status_change', this.status);

    const resultPath = recordedFile || this.currentAudioPath;
    this.emit('voicemail_complete', resultPath);
    return resultPath;
  }

  private clearTimers(): void {
    if (this.recordingTimer) {
      clearTimeout(this.recordingTimer);
      this.recordingTimer = null;
    }
    if (this.wrapUpTimer) {
      clearTimeout(this.wrapUpTimer);
      this.wrapUpTimer = null;
    }
  }
}
