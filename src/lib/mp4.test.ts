import { describe, expect, it } from "vitest";
import { writeMp4, type Sample } from "./mp4";

const write = async (shown: number[]) => {
  const samples: Sample[] = shown.map((at, i) => ({ data: new Uint8Array([i + 1, 7, 7]), shown: at, isKey: i === 0 }));
  const bytes = new Uint8Array(await writeMp4({ width: 1080, height: 1920, fps: 60, config: new Uint8Array([1, 100, 0, 42]), samples }).arrayBuffer());
  const view = new DataView(bytes.buffer);
  /** Everything inside a box, wherever it is. */
  const find = (type: string) => {
    const at = String.fromCharCode(...bytes).indexOf(type);
    return at < 0 ? null : { start: at + 4, u32: (i: number) => view.getUint32(at + 4 + i * 4) };
  };
  return { bytes, view, find };
};

describe("writing an MP4", () => {
  it("is made of boxes that fit together, with the index in front", async () => {
    const { bytes, view } = await write([0, 1, 2]);
    const types: string[] = [];
    let at = 0;
    while (at < bytes.length) {
      types.push(String.fromCharCode(...bytes.slice(at + 4, at + 8)));
      at += view.getUint32(at);
    }
    expect(types).toEqual(["ftyp", "moov", "mdat"]);
    expect(at).toBe(bytes.length);
  });

  it("points at the first picture", async () => {
    const { bytes, find } = await write([0, 1, 2]);
    const offset = find("stco")!.u32(2);
    expect([...bytes.slice(offset, offset + 3)]).toEqual([1, 7, 7]);
    expect(find("ctts")).toBeNull();
    expect(find("elst")).toBeNull();
  });

  it("shows pictures in order when they are decoded out of order", async () => {
    // 0, 3, 1, 2: the third and fourth refer to the second.
    const { find } = await write([0, 3, 1, 2]);
    const { u32 } = find("ctts")!;
    const offsets: number[] = [];
    for (let i = 0; i < u32(1); i++) for (let j = 0; j < u32(2 + i * 2); j++) offsets.push(u32(3 + i * 2));
    const delay = find("elst")!.u32(3);
    expect(offsets.map((offset, i) => i + offset - delay)).toEqual([0, 3, 1, 2]);
    expect(Math.min(...offsets)).toBeGreaterThanOrEqual(0);
  });
});
