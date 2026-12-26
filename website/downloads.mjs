/** Asks GitHub for the newest release and writes its real files into downloads.json. */
import { readFile, writeFile } from "node:fs/promises";

const REPO = "Khizarshah01/writeSimply";
const FILE = new URL("downloads.json", import.meta.url);

/** The first that fits says what a file is. Whatever fits none isn't an installer. */
const KINDS = [
  [/(aarch64|arm64).*\.dmg$/i, "mac", "Apple silicon"],
  [/(x64|x86_64|intel).*\.dmg$/i, "mac", "Intel"],
  [/\.dmg$/i, "mac", "Any Mac"],
  [/\.exe$/i, "windows", "Installer"],
  [/\.msi$/i, "windows", "MSI"],
  [/\.AppImage$/i, "linux", "AppImage"],
  [/\.deb$/i, "linux", "deb"],
  [/\.rpm$/i, "linux", "rpm"],
];

const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`);
if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
const { tag_name, published_at, html_url, assets } = await response.json();

const files = KINDS.flatMap(([pattern, system, kind], i) =>
  assets
    .filter(({ name }) => KINDS.findIndex(([first]) => first.test(name)) === i && pattern.test(name))
    .map(({ size, browser_download_url }) => ({ system, kind, size, url: browser_download_url })),
);
const kept = JSON.parse(await readFile(FILE, "utf8"));
const release = { version: tag_name.replace(/^v/, ""), published: published_at.slice(0, 10), url: html_url, files };
await writeFile(FILE, JSON.stringify({ ...kept, release }, null, 2) + "\n");
console.log(`${release.version}: ${files.map(({ system, kind }) => `${system} ${kind}`).join(", ")}`);
