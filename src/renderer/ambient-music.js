/**
 * Built-in gentle Lo-Fi & Ambient Study Music Engine (3 soothing tracks)
 * Synthesized cleanly via Web Audio API — supports Prev/Next, Seek, and Volume.
 */
window.createAmbientMusicEngine = function createAmbientMusicEngine() {
  const TRACKS = [
    {
      name: 'Lo-Fi Piano',
      duration: 180,
      stepMs: 920,
      lpfHz: 1450,
      chords: [
        [174.61, 220.0, 261.63, 329.63, 392.0],  // Fmaj9
        [164.81, 196.0, 246.94, 293.66, 392.0],  // Em7
        [146.83, 174.61, 220.0, 261.63, 329.63], // Dm9
        [130.81, 164.81, 196.0, 246.94, 293.66], // Cmaj9
      ],
      melody: [523.25, 0, 587.33, 659.25, 0, 587.33, 523.25, 0, 440.0, 0, 523.25, 587.33, 659.25, 0, 493.88, 0],
    },
    {
      name: 'Rainy Rhodes',
      duration: 180,
      stepMs: 1020,
      lpfHz: 1200,
      chords: [
        [146.83, 220.0, 261.63, 329.63], // Dm9
        [196.0, 246.94, 293.66, 349.23], // G7
        [130.81, 196.0, 246.94, 329.63], // Cmaj7
        [110.0, 164.81, 220.0, 261.63],  // Am7
      ],
      melody: [440.0, 0, 493.88, 0, 523.25, 493.88, 440.0, 0, 392.0, 0, 440.0, 0, 523.25, 0, 392.0, 0],
    },
    {
      name: 'Midnight Pad',
      duration: 180,
      stepMs: 1120,
      lpfHz: 1050,
      chords: [
        [130.81, 196.0, 261.63, 311.13], // Cm7
        [174.61, 207.65, 261.63, 311.13], // Fm7
        [155.56, 196.0, 233.08, 293.66], // Ebmaj7
        [138.59, 174.61, 207.65, 261.63], // Dbmaj7
      ],
      melody: [392.0, 0, 0, 466.16, 0, 523.25, 0, 466.16, 392.0, 0, 349.23, 0, 392.0, 0, 0, 0],
    },
  ];

  let ctx = null;
  let masterGain = null;
  let lpf = null;
  let stepTimer = null;
  let clockTimer = null;
  let suspendTimer = null;
  let noiseNode = null;
  let noiseGain = null;
  let playing = false;
  let volume = 0.18;
  let trackIdx = 0;
  let stepIndex = 0;
  let currentTime = 0;

  function ensureContext() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    ctx = new AudioCtx();

    lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = TRACKS[trackIdx].lpfHz;
    lpf.Q.value = 0.6;

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    lpf.connect(masterGain);
    masterGain.connect(ctx.destination);

    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0; let b1 = 0; let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2) * 0.25;
    }

    noiseNode = ctx.createBufferSource();
    noiseNode.buffer = noiseBuffer;
    noiseNode.loop = true;

    noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.0;

    noiseNode.connect(noiseGain);
    noiseGain.connect(lpf);
    noiseNode.start();
  }

  function playRhodesTone(freq, startTime, duration, peakGain) {
    if (!ctx || !lpf) return;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const env = ctx.createGain();

    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, startTime);
    osc2.frequency.setValueAtTime(freq * 2, startTime);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.14, startTime);
    osc2Gain.gain.exponentialRampToValueAtTime(0.01, startTime + Math.min(0.6, duration));

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.045);
    env.gain.exponentialRampToValueAtTime(peakGain * 0.35, startTime + duration * 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc1.connect(env);
    osc2.connect(osc2Gain);
    osc2Gain.connect(env);
    env.connect(lpf);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + duration + 0.05);
    osc2.stop(startTime + duration + 0.05);
  }

  function tick() {
    if (!playing || !ctx) return;
    const track = TRACKS[trackIdx];
    const now = ctx.currentTime + 0.03;

    if (stepIndex % 4 === 0) {
      const chordIdx = Math.floor(stepIndex / 4) % track.chords.length;
      const notes = track.chords[chordIdx];
      notes.forEach((freq, i) => {
        playRhodesTone(freq, now + i * 0.035, 3.8, i === 0 ? 0.14 : 0.085);
      });
    }

    const melFreq = track.melody[stepIndex % track.melody.length];
    if (melFreq > 0) {
      playRhodesTone(melFreq, now + 0.06, 1.45, 0.065);
    }

    stepIndex = (stepIndex + 1) % 64;
  }

  function restartTimers(withCrossfade = false) {
    if (stepTimer) clearInterval(stepTimer);
    if (clockTimer) clearInterval(clockTimer);
    const track = TRACKS[trackIdx];
    if (lpf && ctx) {
      lpf.frequency.setTargetAtTime(track.lpfHz, ctx.currentTime, 0.2);
    }
    if (withCrossfade && ctx && masterGain) {
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(Math.max(0.0001, volume * 0.12), now, 0.06);
      masterGain.gain.setTargetAtTime(Math.max(0.0001, volume * 0.55), now + 0.14, 0.18);
    }
    tick();
    stepTimer = setInterval(tick, track.stepMs);
    clockTimer = setInterval(() => {
      if (!playing) return;
      currentTime += 1;
      if (currentTime >= track.duration) {
        currentTime = 0;
        trackIdx = (trackIdx + 1) % TRACKS.length;
        stepIndex = 0;
        restartTimers(true);
      }
    }, 1000);
  }

  function start() {
    if (playing) return;
    if (suspendTimer) {
      clearTimeout(suspendTimer);
      suspendTimer = null;
    }
    ensureContext();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    playing = true;
    const now = ctx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(Math.max(0.0001, volume * 0.55), now, 0.15);
    if (noiseGain) {
      noiseGain.gain.cancelScheduledValues(now);
      noiseGain.gain.setTargetAtTime(0.03, now, 0.2);
    }
    restartTimers(false);
  }

  function stop() {
    if (!playing) return;
    playing = false;
    if (stepTimer) { clearInterval(stepTimer); stepTimer = null; }
    if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
    if (ctx && masterGain) {
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.0001, now, 0.1);
      if (noiseGain) {
        noiseGain.gain.cancelScheduledValues(now);
        noiseGain.gain.setTargetAtTime(0.0, now, 0.08);
      }
      if (suspendTimer) clearTimeout(suspendTimer);
      suspendTimer = setTimeout(() => {
        suspendTimer = null;
        if (!playing && ctx && ctx.state === 'running') {
          ctx.suspend().catch(() => {});
        }
      }, 420);
    }
  }

  function nextTrack() {
    trackIdx = (trackIdx + 1) % TRACKS.length;
    stepIndex = 0;
    currentTime = 0;
    if (playing) restartTimers(true);
  }

  function prevTrack() {
    trackIdx = (trackIdx - 1 + TRACKS.length) % TRACKS.length;
    stepIndex = 0;
    currentTime = 0;
    if (playing) restartTimers(true);
  }

  function seek(seconds) {
    const track = TRACKS[trackIdx];
    currentTime = Math.min(track.duration, Math.max(0, Math.floor(Number(seconds) || 0)));
    stepIndex = Math.floor((currentTime * 1000) / track.stepMs) % 64;
    if (playing) {
      restartTimers(false);
    }
  }

  function setVolume(volPercent) {
    volume = Math.min(1, Math.max(0, Number(volPercent) / 100));
    if (ctx && masterGain && playing) {
      masterGain.gain.setTargetAtTime(Math.max(0.0001, volume * 0.55), ctx.currentTime, 0.08);
    }
  }

  function getState() {
    const track = TRACKS[trackIdx];
    return {
      title: track.name,
      currentTime,
      duration: track.duration,
      playing,
    };
  }

  return {
    start,
    stop,
    nextTrack,
    prevTrack,
    seek,
    setVolume,
    getState,
    isPlaying: () => playing,
  };
};
