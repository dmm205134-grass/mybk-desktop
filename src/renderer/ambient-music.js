/**
 * Built-in gentle Lo-Fi Electric Piano & Warm Ambient Study Music
 * Synthesized cleanly via Web Audio API — zero external dependencies,
 * works offline & online, and stays soft and relaxing at low volume.
 */
window.createAmbientMusicEngine = function createAmbientMusicEngine() {
  let ctx = null;
  let masterGain = null;
  let lpf = null;
  let stepTimer = null;
  let noiseNode = null;
  let noiseGain = null;
  let playing = false;
  let volume = 0.18; // Default 18% gentle study volume
  let stepIndex = 0;

  // Warm jazz-lofi progression: Fmaj9 -> Em7 -> Dm9 -> Cmaj9 (Hz)
  const CHORDS = [
    [174.61, 220.0, 261.63, 329.63, 392.0],  // Fmaj9
    [164.81, 196.0, 246.94, 293.66, 392.0],  // Em7
    [146.83, 174.61, 220.0, 261.63, 329.63], // Dm9
    [130.81, 164.81, 196.0, 246.94, 293.66], // Cmaj9
  ];

  // Gentle sparse melody notes (pentatonic C major / A minor)
  const MELODY = [
    523.25, 0, 587.33, 659.25,
    0, 587.33, 523.25, 0,
    440.0, 0, 523.25, 587.33,
    659.25, 0, 493.88, 0,
  ];

  function ensureContext() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    ctx = new AudioCtx();

    lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 1450;
    lpf.Q.value = 0.6;

    masterGain = ctx.createGain();
    masterGain.gain.value = volume * 0.55;

    lpf.connect(masterGain);
    masterGain.connect(ctx.destination);

    // Subtle warm vinyl / rain floor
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
    noiseGain.gain.value = 0.032;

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
    const now = ctx.currentTime + 0.03;

    // Trigger warm chord every 4 steps (~3.6s)
    if (stepIndex % 4 === 0) {
      const chordIdx = Math.floor(stepIndex / 4) % CHORDS.length;
      const notes = CHORDS[chordIdx];
      notes.forEach((freq, i) => {
        // Gentle arpeggiated strum (35ms stagger)
        playRhodesTone(freq, now + i * 0.035, 3.8, i === 0 ? 0.14 : 0.085);
      });
    }

    // Soft sparse melody bell
    const melFreq = MELODY[stepIndex % MELODY.length];
    if (melFreq > 0) {
      playRhodesTone(melFreq, now + 0.06, 1.45, 0.065);
    }

    stepIndex = (stepIndex + 1) % 64;
  }

  function start() {
    if (playing) return;
    ensureContext();
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
    playing = true;
    masterGain.gain.setTargetAtTime(volume * 0.55, ctx.currentTime, 0.15);
    tick();
    stepTimer = setInterval(tick, 920);
  }

  function stop() {
    if (!playing) return;
    playing = false;
    if (stepTimer) {
      clearInterval(stepTimer);
      stepTimer = null;
    }
    if (ctx && masterGain) {
      masterGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
    }
  }

  function setVolume(volPercent) {
    volume = Math.min(1, Math.max(0, Number(volPercent) / 100));
    if (ctx && masterGain && playing) {
      masterGain.gain.setTargetAtTime(volume * 0.55, ctx.currentTime, 0.08);
    }
  }

  function isPlaying() {
    return playing;
  }

  return {
    start,
    stop,
    setVolume,
    isPlaying,
  };
};
