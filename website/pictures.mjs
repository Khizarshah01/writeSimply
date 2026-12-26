/**
 * Photographs and films the online app for the page. Nothing is staged but the
 * note: every picture is the built app, typed into key by key.
 *
 *   npm run build && npm start            in one terminal
 *   CHROME=/path/to/chrome npm run pictures [write|card] [wide|tall]
 *
 * Needs a Chrome that can run without a window, ffmpeg and cwebp.
 */
import { spawn, spawnSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { openBrowser } from "./browser.mjs";

const SITE = process.env.SITE ?? "http://localhost:1450/";
const APP = `${SITE}app/`;
const OUT = fileURLToPath(new URL("public/pictures/", import.meta.url));
const FPS = 30;
const SHAPES = { wide: { width: 720, height: 460, scale: 2 }, tall: { width: 390, height: 540, scale: 2 } };
/** How long the end of a film takes to become its beginning, in seconds. */
const FADE = 0.5;

/** Runs in the page before the app does: time stands still until `__step(ms)` moves it on. */
function holdTime() {
  const { setTimeout: wait, Date: RealDate } = window;
  const began = new RealDate(2026, 0, 4, 9, 41).getTime();
  const timers = new Map();
  const frames = new Map();
  let now = 0;
  let ids = 0;
  const every = (repeat) => (run, ms = 0, ...given) => (timers.set(++ids, { run, at: now + ms, repeat: repeat && Math.max(1, ms), given }), ids);
  performance.now = () => now;
  window.Date = class extends RealDate {
    constructor(...given) {
      super(...(given.length ? given : [began + now]));
    }
    static now = () => began + now;
  };
  window.setTimeout = every(false);
  window.setInterval = every(true);
  window.clearTimeout = window.clearInterval = (id) => timers.delete(id);
  window.requestAnimationFrame = (run) => (frames.set(++ids, run), ids);
  window.cancelAnimationFrame = (id) => frames.delete(id);
  const breathe = () => new Promise((done) => wait(done));
  window.__step = async (ms) => {
    const until = now + ms;
    while (true) {
      const [next] = [...timers].filter(([, { at }]) => at <= until).sort(([, a], [, b]) => a.at - b.at);
      if (!next) break;
      const [id, timer] = next;
      now = Math.max(now, timer.at);
      if (timer.repeat) timer.at += timer.repeat;
      else timers.delete(id);
      timer.run(...timer.given);
      await breathe();
    }
    now = until;
    const due = [...frames.values()];
    frames.clear();
    for (const run of due) run(now);
    await breathe();
    // Fades keep to the same clock.
    for (const animation of document.getAnimations()) {
      if (animation.playState === "finished") continue;
      const at = Number(animation.currentTime ?? 0) + ms;
      animation.pause();
      if (at >= animation.effect.getComputedTiming().endTime) animation.finish();
      else animation.currentTime = at;
    }
    await breathe();
  };
}

/** The app in a window of its own, with these settings and this note. */
async function openApp(browser, { width, height, scale }, settings) {
  const { browserContextId } = await browser.call("Target.createBrowserContext");
  const { targetId } = await browser.call("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await browser.call("Target.attachToTarget", { targetId, flatten: true });
  const call = (method, params) => browser.call(method, params, sessionId);
  const run = async (expression) => {
    const { result, exceptionDetails } = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  await call("Page.enable");
  await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
  await call("Emulation.setFocusEmulationEnabled", { enabled: true });
  const stored = { welcomed: true, focusFills: false, ...settings };
  await call("Page.addScriptToEvaluateOnNewDocument", {
    source: `Object.entries(${JSON.stringify(stored)}).forEach(([key, value]) => localStorage.setItem(key, value)); (${holdTime})();`,
  });
  const loaded = browser.loaded(sessionId);
  await call("Page.navigate", { url: APP });
  await loaded;
  const app = {
    run,
    step: (ms) => run(`__step(${ms})`),
    async key(key, modifiers = 0) {
      const [code, text] = { Enter: [13, "\r"], Backspace: [8], Escape: [27] }[key] ?? [/\w/.test(key) ? key.toUpperCase().charCodeAt(0) : 0, key];
      const event = { key, modifiers, windowsVirtualKeyCode: code };
      await call("Input.dispatchKeyEvent", { type: "keyDown", ...event, text: modifiers ? undefined : text });
      await call("Input.dispatchKeyEvent", { type: "keyUp", ...event });
    },
    mouse: (x, y) => call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }),
    async photo(clip) {
      const { data } = await call("Page.captureScreenshot", { format: "png", optimizeForSpeed: true, clip: clip && { ...clip, scale: 1 } });
      return Buffer.from(data, "base64");
    },
    close: () => call("Page.close"),
  };
  do await app.step(100);
  while (!(await run(`!!document.activeElement?.closest(".writing")`)));
  // Time stands still for it, too, so it is always there.
  await run(`document.head.append(Object.assign(document.createElement("style"), { textContent: ".writing { caret-animation: manual }" }))`);
  return app;
}

async function put(app, text) {
  for (const key of text) {
    await app.key(key === "\n" ? "Enter" : key);
    await app.step(30);
  }
}

/** Where the browser keeps the notes, holding one that is still empty. */
const emptyNote = (name, theme, font_size) => ({
  lastNote: name,
  "writesimply-browser-notes": JSON.stringify({
    notes: { [name]: { name, text: "", font: "serif", font_size, theme, saved_at: 1 } },
    folders: [], versions: {}, trash: [], stats: null,
  }),
});

const webp = (file, png, quality) => {
  const { status, stderr } = spawnSync("cwebp", ["-quiet", ...quality, "-o", join(OUT, file), "--", "-"], { input: png });
  if (status) throw new Error(`cwebp: ${stderr}`);
};

// ---- what is in the pictures ---------------------------------------------

/** How long each key takes: people pause between words, and longer after a sentence. */
function* pace(text) {
  let chance = 7;
  for (const key of text) {
    chance = (chance * 16807) % 2147483647;
    const wobble = chance / 2147483647;
    yield [key, key === "." ? 420 : key === " " ? 70 + wobble * 90 : 45 + wobble * 60];
  }
}

const OPENING = "Sunday\nIt rained all morning, so I stayed in and wrote.\n";
const TYPED = "By noon I had two pages and a cold cup of tea. The cat had opinions about both.";

/** Films what happens at these moments, in milliseconds, and keeps its first picture. */
async function record(app, name, seconds, actions) {
  const encoder = spawn("ffmpeg", [
    ..."-v error -y -f image2pipe -framerate".split(" "), `${FPS}`, "-i", "-",
    // Ends where it began, so that it can go round.
    "-filter_complex", `[0]split=2[a][b];[a]trim=end=${FADE},setpts=PTS-STARTPTS[start];[b][start]xfade=duration=${FADE}:offset=${seconds - FADE},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
    ..."-c:v libx264 -preset slow -crf 23 -tune animation -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart".split(" "), join(OUT, `${name}.mp4`),
  ], { stdio: ["pipe", "inherit", "inherit"] });
  const finished = new Promise((done, failed) => encoder.on("exit", (code) => (code ? failed(new Error("ffmpeg failed")) : done())));
  const waiting = [...actions].sort(([a], [b]) => a - b);
  for (let frame = 0; frame < seconds * FPS; frame++) {
    while (waiting[0]?.[0] <= (frame * 1000) / FPS) await waiting.shift()[1]();
    await app.step(1000 / FPS);
    const png = await app.photo();
    if (frame === FADE * FPS) webp(`${name}.webp`, png, ["-q", "86", "-sharp_yuv"]);
    if (!encoder.stdin.write(png)) await new Promise((drained) => encoder.stdin.once("drain", drained));
  }
  encoder.stdin.end();
  await finished;
  await app.close();
}

/** The keys of a text, one after the other, and when the last one is down. */
function typing(app, text, from) {
  const keys = [];
  for (const [key, takes] of pace(text)) {
    keys.push([from, () => app.key(key)]);
    from += takes;
  }
  return { keys, end: from };
}

/** A sleeping cat, a sentence, and everything else stepping aside for it. */
async function write(browser, shape) {
  const app = await openApp(browser, SHAPES[shape], {
    ...emptyNote("Sunday", "light", shape === "wide" ? 22 : 20),
    theme: "light", cat: true, coat: "black", pranks: false,
  });
  await put(app, "# ");
  // The space turns the line into a heading, and only stays behind when time is held.
  await app.key("Backspace");
  await put(app, OPENING);
  await app.mouse(300, 200);
  // Long enough for the cat to have gone back to sleep.
  for (let i = 0; i < 300; i++) await app.step(100);
  await app.mouse(301, 200);
  for (let i = 0; i < 10; i++) await app.step(100);
  const { keys, end } = typing(app, TYPED, 900);
  // A nudge brings the bars back, and is no reason for a cat to get up.
  await record(app, `write-${shape}`, Math.ceil((end + 3200) / 1000), [...keys, [end + 1500, () => app.mouse(303, 200)]]);
}

/** What a link to the page shows when it is shared: the page, closer, and without the buttons. */
async function card(browser) {
  const { targetId } = await browser.call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.call("Target.attachToTarget", { targetId, flatten: true });
  const call = (method, params) => browser.call(method, params, sessionId);
  await call("Page.enable");
  await call("Emulation.setDeviceMetricsOverride", { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
  const loaded = browser.loaded(sessionId);
  await call("Page.navigate", { url: SITE });
  await loaded;
  const style = "* { animation: none !important } main { zoom: 1.5; padding-top: 44px } .actions, .screen button { display: none !important } .intro > p { margin-bottom: 28px }";
  await call("Runtime.evaluate", { expression: `document.head.append(Object.assign(document.createElement("style"), { textContent: "${style}" })); dispatchEvent(new Event("resize"))` });
  await new Promise((settled) => setTimeout(settled, 1500));
  const { data } = await call("Page.captureScreenshot", { format: "jpeg", quality: 88 });
  await writeFile(join(OUT, "card.jpg"), Buffer.from(data, "base64"));
}

const [, , only, size] = process.argv;
const browser = await openBrowser();
try {
  const shapes = Object.keys(SHAPES).filter((shape) => !size || size === shape);
  if (!only || only === "write") await Promise.all(shapes.map((shape) => write(browser, shape)));
  if (!only || only === "card") await card(browser);
} finally {
  browser.close();
}
