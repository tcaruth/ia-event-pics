import dotenv from 'dotenv';
import minimist from 'minimist';
import path from 'path';
import fs from 'fs';
import { createClient } from '@sanity/client';
import type { BoothState, BoothMode } from './hal/types.js';
import { MockCameraDriver, LibcameraDriver } from './hal/camera/libcamera.js';
import { MockAudioDriver, AlsaAudioDriver } from './hal/audio/alsa.js';
import { UniversalInputDriver } from './hal/gpio/keyboard-gpio.js';
import { MockPrinterDriver, CupsPrinterDriver } from './hal/printer/cups-printer.js';
import { BoothWebSocketServer } from './server/websocket.js';
import { createCompositePhoto } from './compositor/sharp-compositor.js';

import { PayphoneController } from './audio/payphone-controller.js';
import { VideoController } from './video/video-controller.js';

dotenv.config();

const args = minimist(process.argv.slice(2));
const eventSlug = args.event || args.e || 'default-event';
const boothName = args.photobooth || args.p || 'booth-1';
const isMock = args.mock || false;

const SANITY_PROJECT_ID = process.env.SANITY_PROJECT_ID || process.env.VITE_SANITY_PROJECT_ID;
const SANITY_DATASET = process.env.SANITY_DATASET || process.env.VITE_SANITY_DATASET || 'production';
const SANITY_API_TOKEN = process.env.SANITY_API_TOKEN;

console.log(`===================================================`);
console.log(` Universal Event Capture Platform Daemon v2.0`);
console.log(` Event Target: ${eventSlug} | Booth: ${boothName}`);
console.log(` Mode: ${isMock ? 'MOCK / DEV' : 'HARDWARE'}`);
console.log(`===================================================`);

let currentState: BoothState = {
  mode: 'photo',
  status: 'idle',
  activeEventSlug: eventSlug,
  eventTitle: 'Loading Event...',
  colors: {
    primary: '#0153A4',
    secondary: '#fe6100',
    surface: '#000000',
    surfaceText: '#ffffff',
  },
};

const wsServer = new BoothWebSocketServer(currentState, 8080);

const camera = isMock ? new MockCameraDriver() : new LibcameraDriver();
const audio = isMock ? new MockAudioDriver() : new AlsaAudioDriver();
const printer = isMock ? new MockPrinterDriver() : new CupsPrinterDriver();
const inputs = new UniversalInputDriver();
const payphone = new PayphoneController(audio);
const videoController = new VideoController(camera, audio);

async function main() {
  await camera.init();
  await audio.init();
  await inputs.init();

  if (SANITY_PROJECT_ID && SANITY_API_TOKEN) {
    const sanity = createClient({
      projectId: SANITY_PROJECT_ID,
      dataset: SANITY_DATASET,
      token: SANITY_API_TOKEN,
      useCdn: false,
      apiVersion: '2023-05-03',
    });

    try {
      console.log(`[Sanity] Fetching event configuration for slug "${eventSlug}"...`);
      const eventData = await sanity.fetch(
        `*[_type == "event" && slug.current == $slug][0]{
          _id,
          title,
          boothMode,
          colors,
          "overlayUrl": overlay.asset->url,
          "audioGreetingUrl": audioGreeting.asset->url,
          videoDurationMode
        }`,
        { slug: eventSlug }
      );

      if (eventData) {
        console.log(`[Sanity] Active Event: "${eventData.title}" | Mode: ${eventData.boothMode || 'photo'}`);
        currentState = {
          ...currentState,
          eventTitle: eventData.title || currentState.eventTitle,
          mode: (eventData.boothMode as BoothMode) || 'photo',
          colors: eventData.colors || currentState.colors,
          overlayUrl: eventData.overlayUrl,
          audioGreetingUrl: eventData.audioGreetingUrl,
          videoDurationMode: eventData.videoDurationMode || 'fixed_60',
        };
        wsServer.updateState(currentState);
      }
    } catch (err) {
      console.warn('[Sanity] Error fetching event details, using default state:', err);
    }
  }

  payphone.on('status_change', (status) => {
    wsServer.updateState({ status });
  });

  videoController.on('status_change', (data) => {
    wsServer.updateState(data);
  });

  videoController.on('tick', (data) => {
    wsServer.updateState(data);
  });

  payphone.on('voicemail_complete', async (recordedFile) => {
    console.log('[Daemon] Generating visualizer MP4 for voicemail:', recordedFile);
    const mp4Path = `./captures/voicemail_${Date.now()}.mp4`;
    await audio.generateWaveformMP4(recordedFile, '', mp4Path);
  });

  inputs.on('picture_trigger', () => handlePictureTrigger());
  inputs.on('print_trigger', () => handlePrintTrigger(1));
  inputs.on('hook_off', () => payphone.handleHookOff());
  inputs.on('hook_on', () => payphone.handleHookOn());

  console.log('[Daemon] Ready and listening for triggers!');
}

async function handlePictureTrigger() {
  if (currentState.status !== 'idle') return;

  console.log('[Daemon] Picture trigger received!');
  wsServer.updateState({ status: 'countdown' });

  setTimeout(async () => {
    wsServer.updateState({ status: 'recording' });
    const rawPhotoPath = `./captures/raw_${Date.now()}.jpg`;

    if (!fs.existsSync('./captures')) fs.mkdirSync('./captures');
    await camera.capturePhoto(rawPhotoPath);

    // Composite using Sharp
    const compositePath = `./captures/composite_${Date.now()}.jpg`;
    const templateXmlPath = path.join(process.cwd(), '../templates/allie-ryan/template.xml');

    await createCompositePhoto({
      templateXmlPath: fs.existsSync(templateXmlPath) ? templateXmlPath : undefined,
      capturedPhotos: [rawPhotoPath],
      qrUrl: `https://iaevent.pics/${currentState.activeEventSlug}`,
      outputPath: compositePath,
      backgroundColor: currentState.colors.surface || '#FFFFFF',
    });

    wsServer.updateState({
      status: 'display',
      latestCaptureUrl: compositePath,
      latestQrUrl: `https://iaevent.pics/${currentState.activeEventSlug}`,
    });
  }, 3000);
}

async function handlePrintTrigger(copies: number = 1) {
  if (!currentState.latestCaptureUrl) return;

  console.log(`[Daemon] Print requested for ${copies} copy/copies`);
  await printer.printImage(currentState.latestCaptureUrl, copies);
}

async function handleHookOff() {
  if (currentState.mode !== 'audio' || currentState.status !== 'idle') return;

  console.log('[Daemon] Payphone Handset Off-Hook!');
  wsServer.updateState({ status: 'recording' });

  if (currentState.audioGreetingUrl) {
    await audio.playGreeting(currentState.audioGreetingUrl);
  }

  await audio.startRecording({ outputPath: `./captures/audio_${Date.now()}.wav` });
}

async function handleHookOn() {
  if (currentState.mode !== 'audio' || currentState.status !== 'recording') return;

  console.log('[Daemon] Payphone Handset On-Hook!');
  wsServer.updateState({ status: 'processing' });
  const recordedPath = await audio.stopRecording();
  console.log('[Daemon] Saved audio recording:', recordedPath);

  wsServer.updateState({ status: 'idle' });
}

main().catch(console.error);
