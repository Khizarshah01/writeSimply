/** Asks GitHub for the newest files of each system and writes them into downloads.json. Not every release has all of them. */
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

const response = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100`);
if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
const releases = (await response.json())
  .filter(({ draft, prerelease }) => !draft && !prerelease)
  .sort((a, b) => b.published_at.localeCompare(a.published_at));

const filesOf = ({ tag_name, assets }) =>
  KINDS.flatMap(([, system, kind], i) =>
    assets
      .filter(({ name }) => KINDS.findIndex(([pattern]) => pattern.test(name)) === i)
      .map(({ size, browser_download_url }) => ({ system, kind, version: tag_name.replace(/^v/, ""), size, url: browser_download_url })),
  );

const files = [...new Set(KINDS.map(([, system]) => system))].flatMap(
  (system) => releases.map((release) => filesOf(release).filter((file) => file.system === system)).find(({ length }) => length) ?? [],
);
const kept = JSON.parse(await readFile(FILE, "utf8"));
await writeFile(FILE, JSON.stringify({ ...kept, files }, null, 2) + "\n");
for (const { system, kind, version } of files) console.log(`${system} ${version} ${kind}`);
