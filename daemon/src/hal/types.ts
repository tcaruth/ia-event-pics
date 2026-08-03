/**
 * Hardware Abstraction Layer (HAL) Type Definitions
 */

export type BoothMode = 'photo' | 'audio' | 'video';

export interface CameraOptions {
  resolution?: [number, number];
  iso?: number;
  rotation?: number;
  flip?: boolean;
}

export interface VideoRecordingOptions {
  durationLimitSeconds?: number;
  audioInputDevice?: string;
  resolution?: [number, number];
  fps?: number;
  outputPath: string;
}

export interface AudioRecordingOptions {
  outputPath: string;
  inputDevice?: string;
  sampleRate?: number;
}

export interface CameraDriver {
  init(): Promise<void>;
  capturePhoto(outputPath: string, options?: CameraOptions): Promise<string>;
  startVideoRecording(options: VideoRecordingOptions): Promise<void>;
  stopVideoRecording(): Promise<string>;
  cleanup(): Promise<void>;
}

export interface AudioDriver {
  init(): Promise<void>;
  playGreeting(filePath: string, outputDevice?: string): Promise<void>;
  stopPlayback(): Promise<void>;
  startRecording(options: AudioRecordingOptions): Promise<void>;
  stopRecording(): Promise<string>;
  generateWaveformMP4(audioPath: string, overlayPath: string, outputPath: string): Promise<string>;
  generateBeepTone(outputPath: string): Promise<string>;
}

export type InputEvent = 'picture_trigger' | 'print_trigger' | 'hook_off' | 'hook_on';

export interface InputDriver {
  init(): Promise<void>;
  on(event: InputEvent, listener: () => void): void;
  setLED(ledId: string, state: boolean): void;
  cleanup(): Promise<void>;
}

export interface PrinterDriver {
  printImage(filePath: string, copies?: number): Promise<boolean>;
}

export interface BoothState {
  mode: BoothMode;
  status: 'idle' | 'countdown' | 'recording' | 'processing' | 'display' | 'error';
  activeEventSlug: string;
  eventTitle: string;
  colors: {
    primary: string;
    secondary: string;
    surface: string;
    surfaceText: string;
  };
  overlayUrl?: string;
  audioGreetingUrl?: string;
  videoDurationMode?: 'fixed_60' | 'unlimited';
  latestCaptureUrl?: string;
  latestQrUrl?: string;
  recordingSeconds?: number;
}
