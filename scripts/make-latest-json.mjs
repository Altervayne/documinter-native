// Writes the Tauri updater manifest (latest.json) for a signed Windows NSIS release build. It runs after
// release-build.ps1 has put the build in src-tauri/target/release/bundle/<version>/. It reads productName
// and version from src-tauri/tauri.conf.json and the GitHub owner/repo from plugins.updater.endpoints[0],
// inlines the NSIS installer's .sig, takes the notes from RELEASE_NOTES.md, and writes latest.json beside
// the installer.
//   node scripts/make-latest-json.mjs                 Use this checkout.
//   node scripts/make-latest-json.mjs --root DIR      Read and write under DIR instead, laid out like the repo.
// A missing .sig fails the run: the build ran without the signing variables or without
// createUpdaterArtifacts, and a manifest without it would ship an update no client can verify.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PLATFORM = "windows-x86_64";

const rootFlag = process.argv.indexOf("--root");
const ROOT =
  rootFlag >= 0 && process.argv[rootFlag + 1]
    ? resolve(process.argv[rootFlag + 1])
    : join(dirname(fileURLToPath(import.meta.url)), "..");

/** Stops the run with a message and a non-zero exit. */
function fail(message) {
  console.error(`make-latest-json: ${message}`);
  process.exit(1);
}

/** The GitHub releases base URL, from an endpoint like .../<owner>/<repo>/releases/latest/download/latest.json. */
function releasesBase(conf) {
  const endpoint = conf?.plugins?.updater?.endpoints?.[0];
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/releases\//.exec(endpoint ?? "");
  if (!match) fail(`plugins.updater.endpoints[0] is not a GitHub releases URL: ${endpoint}`);
  return `https://github.com/${match[1]}/${match[2]}/releases`;
}

/** The notes body: the whole file, minus its "# <productName> - Release <v>" title ("Pre-release" for a version with a dash): the
 *  prompt already shows it. The prompt is plain text, so the other titles lose their # marks. */
function readNotes(path, productName, version) {
  if (!existsSync(path)) fail(`no release notes at ${path}.`);
  const lines = readFileSync(path, "utf8").replace(/\r\n?/g, "\n").split("\n");
  const escaped = productName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const kind = version.includes("-") ? "Pre-release" : "Release";
  const title = new RegExp(`^(?:# )?${escaped} - (Release|Pre-release) (\\S+)\\s*$`).exec(lines[0] ?? "");
  if (title) {
    if (title[1] !== kind || title[2] !== version) {
      fail(`RELEASE_NOTES.md is titled "${title[1]} ${title[2]}", but the build is "${kind} ${version}". Update the notes first.`);
    }
    lines.shift();
  }
  return lines.map((line) => line.replace(/^#{1,6}\s+/, "")).join("\n").trim();
}

const confPath = join(ROOT, "src-tauri", "tauri.conf.json");
if (!existsSync(confPath)) fail(`no tauri.conf.json at ${confPath}.`);
const conf = JSON.parse(readFileSync(confPath, "utf8"));
const { productName, version } = conf;
if (!productName) fail("tauri.conf.json has no productName.");
if (!version) fail("tauri.conf.json has no version.");
const releases = releasesBase(conf);

const bundleDir = join(ROOT, "src-tauri", "target", "release", "bundle", version);
const installer = `${productName}_${version}_x64-setup.exe`;
const sigPath = join(bundleDir, `${installer}.sig`);
if (!existsSync(sigPath)) {
  fail(
    `no signature at ${sigPath}. Build with npm run release:build, which signs, and keep ` +
      "bundle.createUpdaterArtifacts true.",
  );
}
if (!existsSync(join(bundleDir, installer))) fail(`no installer at ${join(bundleDir, installer)}.`);

// GitHub renames uploaded assets, turning spaces into dots, so the URL must name the asset as GitHub
// stores it ("My App_1.0.0_x64-setup.exe" is served as "My.App_1.0.0_x64-setup.exe").
const assetName = installer.replace(/ /g, ".");

const signature = readFileSync(sigPath, "utf8").trim();
if (!signature) fail(`${sigPath} is empty.`);

const manifest = {
  version,
  notes: readNotes(join(ROOT, "RELEASE_NOTES.md"), productName, version),
  // RFC 3339 in UTC, whole seconds.
  pub_date: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  platforms: {
    [PLATFORM]: {
      signature,
      url: `${releases}/download/v${version}/${encodeURIComponent(assetName)}`,
    },
  },
};

const outPath = join(bundleDir, "latest.json");
writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`make-latest-json: wrote ${outPath} for ${productName} ${version}.`);
