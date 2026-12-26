/**
 * Puts the site online: builds it and replaces what is in the gh-pages branch,
 * which GitHub Pages shows. The other branches stay as they are.
 *
 *   npm run deploy
 */
import { spawnSync } from "node:child_process";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));

function run(command, args, options = {}) {
  const { status, stdout } = spawnSync(command, args, { cwd: here, stdio: ["inherit", "pipe", "inherit"], encoding: "utf8", ...options });
  if (status) throw new Error(`${command} ${args[0]} failed`);
  return stdout.trim();
}

process.env.SITE_URL ??= "https://writesimply.0xrinx.in/";
run("npm", ["run", "build"]);

const [name, email, commit] = run("git", ["log", "-1", "--format=%an%n%ae%n%h"]).split("\n");
const remote = run("git", ["remote", "get-url", "origin"]);
const site = await mkdtemp(join(tmpdir(), "writesimply-site-"));
try {
  await cp(join(here, "dist"), site, { recursive: true });
  // The files are ready as they are; GitHub shouldn't build anything from them.
  await writeFile(join(site, ".nojekyll"), "");
  const git = (...args) => run("git", ["-c", `user.name=${name}`, "-c", `user.email=${email}`, ...args], { cwd: site });
  git("init", "--quiet", "--initial-branch=gh-pages");
  git("add", "--all");
  git("commit", "--quiet", "--message", `Website from ${commit}`);
  git("push", "--force", remote, "gh-pages");
} finally {
  await rm(site, { recursive: true });
}
console.log(`Sent. It is at ${process.env.SITE_URL} in a minute or two.`);
