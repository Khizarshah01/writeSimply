/** Fills in what index.html leaves open: the film, the downloads and what a shared link shows. */
import { readFile } from "node:fs/promises";

const NARROW = "(max-width: 560px)";

const screen = () => `<figure class="screen">
        <picture>
          <source media="${NARROW}" srcset="/pictures/write-tall.webp" />
          <img src="/pictures/write-wide.webp" alt="writeSimply: a page with a note called Sunday, and a small black cat asleep in the corner." />
        </picture>
        <button type="button" aria-label="Pause the film" hidden></button>
      </figure>`;

const SYSTEMS = { mac: "macOS", windows: "Windows", linux: "Linux" };
const megabytes = (size) => `${(size / 1e6).toFixed(size < 1e7 ? 1 : 0)} MB`;
const isBefore = (a, b) => a.localeCompare(b, "en", { numeric: true }) < 0;

const listed = new Intl.ListFormat("en");
/** The systems that stop people from opening what isn't signed. */
const STRICT = ["mac", "windows"];

/** One file for each system, and what people should know before they open it. */
export function downloads({ matchesPageFrom, testedFrom, signedFrom, files }) {
  const offered = Object.keys(SYSTEMS).flatMap((system) => files.find((file) => file.system === system) ?? []);
  const rows = offered.map(({ system, kind, version, size, url }) => {
    const about = [version, kind !== "Installer" && kind].filter(Boolean).join(", ");
    return `<li><a data-system="${system}" href="${url}" title="${megabytes(size)}"><b>${SYSTEMS[system]}</b> ${about} <em>${megabytes(size)}</em></a></li>`;
  });
  const names = (some) => listed.format(some.map(({ system }) => SYSTEMS[system]));
  const missing = (since) => ({ system, version }) => !since[system] || isBefore(version, since[system]);
  const older = offered.filter(({ version }) => isBefore(version, matchesPageFrom));
  const untested = offered.filter((file) => !older.includes(file) && missing(testedFrom)(file));
  const unsigned = offered.filter((file) => STRICT.includes(file.system) && missing(signedFrom)(file));
  const notes = [
    older.length && `${names(older)} still ${older.length > 1 ? "have" : "has"} an older, simpler version.`,
    untested.length && `The ${names(untested)} ${untested.length > 1 ? "versions are" : "version is"} new and not tested yet.`,
    unsigned.length && `${names(unsigned)} will warn you, because the app isn’t signed.`,
  ].filter(Boolean);
  return `<section class="downloads" id="download">
      <h2>Download <small><a href="https://github.com/Khizarshah01/writeSimply/releases">All versions</a></small></h2>
      <ul>
        ${rows.join("\n        ")}
      </ul>
      ${notes.length ? `<p class="small">${notes.join(" ")}</p>` : ""}
    </section>`;
}

/** Networks want whole addresses here, so this needs to know where the site will be. */
function social(site) {
  if (!site) return "";
  const at = (path) => new URL(path, site.endsWith("/") ? site : `${site}/`).href;
  return `<link rel="canonical" href="${at("")}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="writeSimply" />
  <meta property="og:description" content="Distraction-free writing. Free and open source, in your browser or on your desktop." />
  <meta property="og:url" content="${at("")}" />
  <meta property="og:image" content="${at("pictures/card.jpg")}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="The writeSimply logo, the words “Distraction-free writing.” and the app with a note on a white page." />
  <meta name="twitter:card" content="summary_large_image" />`;
}

export const page = () => ({
  name: "writesimply:page",
  transformIndexHtml: {
    order: "pre",
    async handler(html) {
      const data = JSON.parse(await readFile(new URL("downloads.json", import.meta.url), "utf8"));
      const site = process.env.SITE_URL;
      if (!site) console.warn("SITE_URL is not set, so shared links will show no picture.");
      return html
        .replace("<!-- screen -->", screen)
        .replace("<!-- downloads -->", () => downloads(data))
        .replace("<!-- social -->", () => social(site));
    },
  },
});
