import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DESKTOP_PKG_REL = "desktop/electron/package.json";
const DESKTOP_PKG_ABS = path.join(ROOT, DESKTOP_PKG_REL);
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?$/;

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

function git(args, opts = {}) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", ...opts }).trim();
}

function tagExists(tag) {
  try {
    execFileSync("git", ["rev-parse", "-q", "--verify", `refs/tags/${tag}`], { cwd: ROOT, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function computeNextVersion(current, arg) {
  const m = SEMVER_RE.exec(current);
  if (!m) fail(`Invalid current version in ${DESKTOP_PKG_REL}: ${current}`);
  const major = Number(m[1]);
  const minor = Number(m[2]);
  const patch = Number(m[3]);

  if (arg === "patch") return `${major}.${minor}.${patch + 1}`;
  if (arg === "minor") return `${major}.${minor + 1}.0`;
  if (arg === "major") return `${major + 1}.0.0`;
  if (SEMVER_RE.test(arg)) return arg;

  fail("Usage: node scripts-actu/release.mjs <patch|minor|major|X.Y.Z[-rc.N]>");
}

const arg = process.argv[2];
if (!arg || process.argv.length > 3) {
  fail("Usage: node scripts-actu/release.mjs <patch|minor|major|X.Y.Z[-rc.N]>");
}

if (git(["status", "--porcelain"]).length > 0) {
  fail("Git working tree is dirty. Commit or stash changes before releasing.");
}

const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]);
if (!branch || branch === "HEAD") {
  fail("Cannot release from a detached HEAD.");
}

const rawPkg = readFileSync(DESKTOP_PKG_ABS, "utf8");
const pkg = JSON.parse(rawPkg);
const nextVersion = computeNextVersion(pkg.version, arg);
const tag = `v${nextVersion}`;

if (tagExists(tag)) {
  fail(`Tag ${tag} already exists.`);
}

const updatedPkg = rawPkg.replace(/("version"\s*:\s*)"[^"]+"/, `$1"${nextVersion}"`);
if (updatedPkg !== rawPkg) {
  writeFileSync(DESKTOP_PKG_ABS, updatedPkg, "utf8");
  git(["add", "--", DESKTOP_PKG_REL]);
  git(["commit", "-m", `release ${tag}`, "--", DESKTOP_PKG_REL]);
} else {
  git(["commit", "--allow-empty", "-m", `release ${tag}`]);
}

git(["tag", "-a", tag, "-m", `release ${tag}`]);
console.log(`Created release commit and tag ${tag}. Push with:`);
console.log(`git push origin ${branch} ${tag}`);
