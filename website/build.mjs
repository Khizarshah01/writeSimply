/** Builds the page into dist/ and the real app, from ../src, into dist/app/. */
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { page } from "./page.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const repo = join(here, "..");
const appDir = join(here, "dist/app");

/** Where the app asks for a sound from the root of its window, and has a folder of its own here. */
const SOUNDS = { "/src/components/cat/voice.ts": "meow.mp3", "/src/hooks/useSprint.ts": "ding.mp3" };

/** The app as it is, with what a web page needs around it. */
function online() {
  return {
    name: "writesimply:online",
    enforce: "pre",
    transform(code, id) {
      const sound = Object.entries(SOUNDS).find(([file]) => id === join(repo, file))?.[1];
      return sound && code.replaceAll(`"/${sound}"`, `(import.meta.env.BASE_URL + "${sound}")`);
    },
    transformIndexHtml: {
      order: "pre",
      async handler(html) {
        const { app } = JSON.parse(await readFile(join(repo, "src-tauri/tauri.conf.json"), "utf8"));
        const rules = app.security.csp.replace(" ipc: http://ipc.localhost", "");
        const changes = [
          ["<title>writeSimply</title>", `<title>writeSimply online</title>
  <meta name="description" content="Write in your browser. Your notes stay in it." />
  <meta http-equiv="Content-Security-Policy" content="${rules}" />`],
          ['src="/src/main.tsx"', 'src="/website/online/start.ts"'],
          ["<body>", `<body>
  <noscript>writeSimply needs JavaScript to run in a browser.</noscript>
  <main id="elsewhere" class="elsewhere" hidden>
    <h1>writeSimply is open in another tab</h1>
    <p>Two at once could overwrite each other’s notes. Close the other tab, and your writing opens here by itself.</p>
  </main>`],
        ];
        for (const [from, to] of changes) {
          if (!html.includes(from)) throw new Error(`index.html of the app has changed: ${from} is gone, see website/build.mjs`);
          html = html.replace(from, to);
        }
        return html;
      },
    },
  };
}

await build({
  root: here,
  configFile: false,
  base: "./",
  plugins: [page()],
  build: { outDir: "dist", emptyOutDir: true },
});

await build({
  root: repo,
  configFile: join(repo, "vite.config.ts"),
  base: "./",
  plugins: [online()],
  build: { outDir: appDir, emptyOutDir: true },
});

// A path from the root would work here and break wherever the site has a folder of its own.
for (const name of await readdir(appDir, { recursive: true })) {
  if (!/\.(js|css|html)$/.test(name)) continue;
  const lost = (await readFile(join(appDir, name), "utf8")).match(/["'(]\/[\w-]+\.(mp3|svg|png|js|css)["')]/);
  if (lost) throw new Error(`dist/app/${name} asks for ${lost[0]}, which is not there. See SOUNDS in website/build.mjs`);
}
