import type { Film } from "./film";
import { writeMp4, type Sample } from "./mp4";

export const FPS = 60;
/** Best first. What a computer can't do, it says so. */
const CODECS = ["avc1.64002a", "avc1.4d402a", "avc1.42e02a", "avc1.640028", "avc1.42e028"];

async function findConfig(width: number, height: number): Promise<VideoEncoderConfig | null> {
  if (!("VideoEncoder" in window)) return null;
  for (const codec of CODECS) {
    const config: VideoEncoderConfig = { codec, width, height, framerate: FPS, bitrate: 5_000_000, avc: { format: "avc" } };
    const { supported } = await VideoEncoder.isConfigSupported(config).catch(() => ({ supported: false }));
    if (supported) return config;
  }
  return null;
}

export const canRecord = async (width: number, height: number) => !!(await findConfig(width, height));

/** Plays the film once, picture by picture, and returns it as an MP4. Null if stopped. */
export async function record(film: Film, width: number, height: number, onProgress: (done: number) => void, signal: AbortSignal): Promise<Blob | null> {
  const config = await findConfig(width, height);
  if (!config) throw "this computer can't make videos";
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const samples: Sample[] = [];
  let description: Uint8Array | null = null;
  let failure: unknown = null;
  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      const given = metadata?.decoderConfig?.description;
      if (given) description = ArrayBuffer.isView(given) ? new Uint8Array(given.buffer, given.byteOffset, given.byteLength).slice() : new Uint8Array(given).slice();
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, shown: Math.round((chunk.timestamp * FPS) / 1e6), isKey: chunk.type === "key" });
    },
    error: (error) => (failure = error),
  });
  try {
    encoder.configure(config);
    for (let i = 0; !film.isOver; i++) {
      film.advance(1 / FPS);
      film.draw(ctx);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      encoder.encode(frame, { keyFrame: i % (FPS * 4) === 0 });
      frame.close();
      if (i % 6 === 0) onProgress(Math.min(1, film.time / film.seconds));
      // Lets the window breathe, and the encoder catch up.
      do await pause();
      while (encoder.encodeQueueSize > 12 && !failure && !signal.aborted);
      if (signal.aborted) return null;
      if (failure) throw failure;
    }
    await encoder.flush();
    if (failure) throw failure;
    if (!description) throw "the encoder gave no description";
    return writeMp4({ width, height, fps: FPS, config: description, samples });
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
}

/** Unlike a timer this isn't slowed down when the window is covered. */
const channel = new MessageChannel();
let resume = () => {};
channel.port1.onmessage = () => resume();
const pause = () =>
  new Promise<void>((resolve) => {
    resume = resolve;
    channel.port2.postMessage(null);
  });
