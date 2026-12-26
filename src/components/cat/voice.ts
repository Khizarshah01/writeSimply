/** The meow is a recording, `public/meow.mp3`. The other sounds are made from scratch. */

/** How long the recording is silent before the meow. */
const LEAD_IN = 0.14;
/** A sound that had to wait longer than this has missed its moment. */
const TOO_LATE = 0.8;
const QUIET_FOR = 1000;

let context: AudioContext | null = null;
let playing = 0;
let rest: ReturnType<typeof setTimeout> | undefined;
let recording: Promise<AudioBuffer> | null = null;

/** Plays what `prepare` returns. Browsers hold sound back until the first click or key. */
async function play(prepare: (ctx: AudioContext) => Promise<AudioBufferSourceNode>, from = 0) {
  clearTimeout(rest);
  playing++;
  try {
    context ??= new AudioContext();
    const asked = performance.now();
    if (context.state !== "running") await context.resume();
    const source = await prepare(context);
    if ((performance.now() - asked) / 1000 > TOO_LATE) return;
    await new Promise((ended) => {
      source.onended = ended;
      source.start(0, from);
    });
  } catch (error) {
    console.error("Couldn't play the cat:", error);
  } finally {
    playing--;
    // An open audio device keeps the computer from going to sleep.
    if (!playing) rest = setTimeout(() => void context?.suspend(), QUIET_FOR);
  }
}

function load(ctx: AudioContext): Promise<AudioBuffer> {
  recording ??= fetch("/meow.mp3")
    .then((response) => response.arrayBuffer())
    .then((data) => ctx.decodeAudioData(data));
  // Next time may go better.
  recording.catch(() => (recording = null));
  return recording;
}

/** Lower and slower below 1, higher and quicker above it. */
export function meow(pitch = 1) {
  return play(async (ctx) => {
    const source = ctx.createBufferSource();
    source.buffer = await load(ctx);
    source.playbackRate.value = pitch * (0.96 + Math.random() * 0.08);
    source.connect(ctx.destination);
    return source;
  }, LEAD_IN);
}

/** Something small and hard landing on wood. */
export function knock(force = 1) {
  return play(async (ctx) => {
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.1), ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    const tone = (340 + Math.random() * 90) * Math.PI * 2;
    for (let i = 0; i < samples.length; i++) {
      const t = i / ctx.sampleRate;
      samples[i] = force * 0.22 * Math.exp(-t * 62) * (Math.sin(tone * t) + 0.45 * Math.sin(tone * 2.76 * t));
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    return source;
  });
}

/** Low noise, opened and shut about 25 times a second. */
export function purr() {
  return play(async (ctx) => {
    const start = ctx.currentTime;
    const length = 1.9;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    let level = 0;
    for (let i = 0; i < samples.length; i++) {
      level = level * 0.97 + (Math.random() * 2 - 1) * 0.12;
      const beat = Math.max(0, Math.sin((i / ctx.sampleRate) * Math.PI * 2 * 25)) ** 2;
      samples[i] = level * beat;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    const loudness = ctx.createGain();
    loudness.gain.setValueAtTime(0, start);
    loudness.gain.linearRampToValueAtTime(0.22, start + 0.25);
    loudness.gain.setValueAtTime(0.22, start + 1.4);
    loudness.gain.linearRampToValueAtTime(0, start + length);
    noise.connect(filter).connect(loudness).connect(ctx.destination);
    return noise;
  });
}
