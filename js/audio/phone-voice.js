const PHONE_RING_PERIOD_MS = 1800;
const PHONE_RING_BEEPS = [{ freq: 880, when: 0 }, { freq: 660, when: 0.16 }, { freq: 880, when: 0.32 }, { freq: 660, when: 0.48 }];
const PHONE_VOICE_SYLLABLE_MS = { min: 80, max: 140 };
const PHONE_VOICE_GAP_MS = { min: 20, max: 60 };
const PHONE_VOICE_PITCH_HZ = { min: 140, max: 260 };
const PHONE_VOICE_BAND_HZ = { min: 300, max: 3400 };
const PHONE_VOICE_PITCH_JITTER = 0.15;
const PHONE_VOICE_MIN_SYLLABLES = 6;
const PHONE_VOICE_CHARS_PER_SYLLABLE = 4;
const PHONE_VOICE_LEVEL = 0.16;
const PHONE_VOICE_NOISE_LEVEL = 0.012;

function phoneVoiceRange(rng, range) {
  return range.min + rng() * (range.max - range.min);
}

function phoneVoiceSyllableCount(text) {
  return Math.max(PHONE_VOICE_MIN_SYLLABLES, Math.round(text.length / PHONE_VOICE_CHARS_PER_SYLLABLE));
}

function phoneRingBurst() {
  if (!AC || paused || !started) return;
  for (const beep of PHONE_RING_BEEPS) tone(beep.freq, 0.12, 'square', 0.07, 0, beep.when);
}

function playPhoneRing() {
  if (!AC) return () => {};
  phoneRingBurst();
  const timer = setInterval(phoneRingBurst, PHONE_RING_PERIOD_MS);
  return () => clearInterval(timer);
}

function phoneTelephoneBand() {
  const high = AC.createBiquadFilter();
  high.type = 'highpass'; high.frequency.value = PHONE_VOICE_BAND_HZ.min;
  const low = AC.createBiquadFilter();
  low.type = 'lowpass'; low.frequency.value = PHONE_VOICE_BAND_HZ.max;
  high.connect(low);
  low.connect(dest());
  return high;
}

function phoneVoiceNoiseBed(band, startAt, seconds, rng) {
  const length = Math.max(1, Math.floor(AC.sampleRate * seconds));
  const buffer = AC.createBuffer(1, length, AC.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) samples[i] = rng() * 2 - 1;
  const source = AC.createBufferSource();
  source.buffer = buffer;
  const level = AC.createGain();
  level.gain.value = PHONE_VOICE_NOISE_LEVEL;
  source.connect(level);
  level.connect(band);
  source.start(startAt);
  source.stop(startAt + seconds);
}

function phoneVoiceSyllable(band, startAt, seconds, rng) {
  const source = AC.createOscillator();
  source.type = rng() < 0.5 ? 'square' : 'sawtooth';
  const jitter = 1 + (rng() * 2 - 1) * PHONE_VOICE_PITCH_JITTER;
  source.frequency.setValueAtTime(phoneVoiceRange(rng, PHONE_VOICE_PITCH_HZ) * jitter, startAt);
  const formant = AC.createBiquadFilter();
  formant.type = 'bandpass';
  formant.frequency.value = phoneVoiceRange(rng, PHONE_VOICE_BAND_HZ);
  formant.Q.value = 2.5;
  const envelope = AC.createGain();
  envelope.gain.setValueAtTime(0.0001, startAt);
  envelope.gain.exponentialRampToValueAtTime(PHONE_VOICE_LEVEL, startAt + seconds * 0.2);
  envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + seconds);
  source.connect(formant);
  formant.connect(envelope);
  envelope.connect(band);
  source.start(startAt);
  source.stop(startAt + seconds + 0.02);
}

function playPhoneVoice(text, randomSource) {
  if (!AC) return 0;
  const rng = randomSource || Math.random;
  const band = phoneTelephoneBand();
  let cursorSeconds = AC.currentTime;
  const startAt = cursorSeconds;
  const syllables = phoneVoiceSyllableCount(text);
  for (let i = 0; i < syllables; i++) {
    const seconds = phoneVoiceRange(rng, PHONE_VOICE_SYLLABLE_MS) / 1000;
    phoneVoiceSyllable(band, cursorSeconds, seconds, rng);
    cursorSeconds += seconds + phoneVoiceRange(rng, PHONE_VOICE_GAP_MS) / 1000;
  }
  phoneVoiceNoiseBed(band, startAt, cursorSeconds - startAt, rng);
  return Math.round((cursorSeconds - startAt) * 1000);
}
