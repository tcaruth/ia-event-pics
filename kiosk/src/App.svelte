<script lang="ts">
  import { onMount } from 'svelte';
  import AttractScreen from './components/AttractScreen.svelte';
  import CountdownScreen from './components/CountdownScreen.svelte';
  import ResultScreen from './components/ResultScreen.svelte';
  import AudioGuestbookScreen from './components/AudioGuestbookScreen.svelte';
  import VideoGuestbookScreen from './components/VideoGuestbookScreen.svelte';

  interface State {
    mode: string;
    status: string;
    eventTitle: string;
    colors: { primary: string; secondary: string; surface: string; surfaceText: string };
    latestCaptureUrl?: string;
    latestQrUrl?: string;
  }

  let state = $state<State>({
    mode: 'photo',
    status: 'idle',
    eventTitle: 'IA Event Pics',
    colors: { primary: '#0153A4', secondary: '#fe6100', surface: '#000000', surfaceText: '#ffffff' },
  });

  let ws: WebSocket | null = null;
  let countdownNum = $state(3);

  onMount(() => {
    connectWs();
  });

  function connectWs() {
    ws = new WebSocket('ws://localhost:8080');

    ws.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data);
        if (data.type === 'STATE_UPDATE') {
          state = data.state;
        }
      } catch (e) {}
    };

    ws.onclose = () => {
      setTimeout(connectWs, 2000);
    };
  }

  function handleStart() {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'TRIGGER_START' }));
    }
  }

  function handlePrint(copies: number) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'TRIGGER_PRINT', copies }));
    }
  }

  function handleDone() {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'TRIGGER_DONE' }));
    }
  }
</script>

<main>
  {#if state.mode === 'video'}
    <VideoGuestbookScreen
      status={state.status}
      eventTitle={state.eventTitle}
      primaryColor={state.colors?.primary}
      secondaryColor={state.colors?.secondary}
      videoUrl={state.latestCaptureUrl}
      onStartRecording={handleStart}
      onStopRecording={handleDone}
      onReRecord={handleStart}
      onSubmit={handleDone}
    />
  {:else if state.mode === 'audio'}
    <AudioGuestbookScreen
      status={state.status}
      eventTitle={state.eventTitle}
      primaryColor={state.colors?.primary}
      secondaryColor={state.colors?.secondary}
    />
  {:else if state.status === 'idle'}
    <AttractScreen
      eventTitle={state.eventTitle}
      primaryColor={state.colors?.primary}
      secondaryColor={state.colors?.secondary}
      onStart={handleStart}
    />
  {:else if state.status === 'countdown' || state.status === 'recording'}
    <CountdownScreen
      countdown={countdownNum}
      isRecording={state.status === 'recording'}
      primaryColor={state.colors?.primary}
    />
  {:else if state.status === 'display'}
    <ResultScreen
      captureUrl={state.latestCaptureUrl}
      qrUrl={state.latestQrUrl}
      primaryColor={state.colors?.primary}
      secondaryColor={state.colors?.secondary}
      onPrint={handlePrint}
      onDone={handleDone}
    />
  {/if}
</main>

<style>
  main {
    position: absolute;
    inset: 0;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
  }
</style>
