/** Puts encoded H.264 pictures into an MP4 file. One silent track, all of it in memory. */

export interface Sample {
  data: Uint8Array;
  /** When it is shown, counted in pictures. They come in the order they are decoded. */
  shown: number;
  isKey: boolean;
}

interface Track {
  width: number;
  height: number;
  fps: number;
  /** The decoder's configuration, as the encoder gives it ("avcC"). */
  config: Uint8Array;
  samples: Sample[];
}

type Part = Uint8Array | number[];

const u16 = (n: number) => [(n >> 8) & 255, n & 255];
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));
const zeros = (n: number) => new Array<number>(n).fill(0);
const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);

function join(parts: Part[]): Uint8Array {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

const box = (type: string, ...parts: Part[]) => {
  const inside = join(parts);
  return join([u32(inside.length + 8), ascii(type), inside]);
};
const fullBox = (type: string, flags: number, ...parts: Part[]) => box(type, u32(flags), ...parts);

/** Writes equal neighbours once, with how many there are. */
function runs(values: number[]): number[] {
  const pairs: [count: number, value: number][] = [];
  for (const value of values) {
    const last = pairs[pairs.length - 1];
    if (last?.[1] === value) last[0]++;
    else pairs.push([1, value]);
  }
  return [...u32(pairs.length), ...pairs.flatMap(([count, value]) => [...u32(count), ...u32(value)])];
}

export function writeMp4({ width, height, fps, config, samples }: Track): Blob {
  const count = samples.length;
  // Pictures that refer to later ones are shown after them, so all wait a little.
  const delay = Math.max(0, ...samples.map(({ shown }, i) => i - shown));
  const offsets = samples.map(({ shown }, i) => shown - i + delay);

  const moov = (start: number) =>
    box(
      "moov",
      fullBox("mvhd", 0, u32(0), u32(0), u32(fps), u32(count), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(2)),
      box(
        "trak",
        fullBox("tkhd", 3, u32(0), u32(0), u32(1), u32(0), u32(count), zeros(8), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(width * 0x10000), u32(height * 0x10000)),
        ...(delay ? [box("edts", fullBox("elst", 0, u32(1), u32(count), u32(delay), u32(0x10000)))] : []),
        box(
          "mdia",
          fullBox("mdhd", 0, u32(0), u32(0), u32(fps), u32(count), u16(0x55c4), u16(0)),
          fullBox("hdlr", 0, u32(0), ascii("vide"), zeros(12), ascii("video"), [0]),
          box(
            "minf",
            fullBox("vmhd", 1, zeros(8)),
            box("dinf", fullBox("dref", 0, u32(1), fullBox("url ", 1))),
            box(
              "stbl",
              fullBox(
                "stsd",
                0,
                u32(1),
                box(
                  "avc1",
                  zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), u16(0xffff),
                  box("avcC", config),
                  // What the browser makes of colours on a canvas: BT.709.
                  box("colr", ascii("nclx"), u16(1), u16(1), u16(1), [0]),
                ),
              ),
              fullBox("stts", 0, runs(samples.map(() => 1))),
              ...(offsets.some(Boolean) ? [fullBox("ctts", 0, runs(offsets))] : []),
              fullBox("stss", 0, u32(samples.filter(({ isKey }) => isKey).length), samples.flatMap(({ isKey }, i) => (isKey ? u32(i + 1) : []))),
              fullBox("stsc", 0, u32(1), u32(1), u32(count), u32(1)),
              fullBox("stsz", 0, u32(0), u32(count), samples.flatMap(({ data }) => u32(data.length))),
              fullBox("stco", 0, u32(1), u32(start)),
            ),
          ),
        ),
      ),
    );

  const type = box("ftyp", ascii("isom"), u32(0x200), ascii("isomiso2avc1mp41"));
  const size = samples.reduce((sum, { data }) => sum + data.length, 0);
  // In front, so that it can start before all of it has arrived.
  const head = moov(type.length + moov(0).length + 8);
  return new Blob([type, head, new Uint8Array([...u32(size + 8), ...ascii("mdat")]), ...samples.map(({ data }) => data)] as BlobPart[], { type: "video/mp4" });
}
