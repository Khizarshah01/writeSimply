/** A browser without a window, driven over its debugging port. Set CHROME to the one to use. */
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export async function openBrowser(...more) {
  const profile = await mkdtemp(join(tmpdir(), "writesimply-"));
  const flags = ["--headless", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--hide-scrollbars", "--mute-audio", "--force-color-profile=srgb", ...more];
  const chrome = spawn(process.env.CHROME ?? "google-chrome", flags);
  const address = await new Promise((found, failed) => {
    let said = "";
    chrome.stderr.on("data", (data) => {
      said += data;
      const match = said.match(/ws:\/\/\S+/);
      if (match) found(match[0]);
    });
    chrome.on("error", failed);
    chrome.on("exit", () => failed(new Error(said)));
  });
  const socket = new WebSocket(address);
  await new Promise((opened) => (socket.onopen = opened));
  const waiting = new Map();
  let calls = 0;
  let onLoad = {};
  socket.onmessage = ({ data }) => {
    const { id, result, error, method, sessionId } = JSON.parse(data);
    if (method === "Page.loadEventFired") onLoad[sessionId]?.();
    if (!id) return;
    const { resolve, reject } = waiting.get(id);
    waiting.delete(id);
    if (error) reject(new Error(error.message));
    else resolve(result);
  };
  const call = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      waiting.set(++calls, { resolve, reject });
      socket.send(JSON.stringify({ id: calls, method, params, sessionId }));
    });
  return { call, loaded: (session) => new Promise((resolve) => (onLoad[session] = resolve)), close: () => (socket.close(), chrome.kill()) };
}

