/**
 * Builds THE SYSTEM Chrome Control Panel static PWA into `console/dist/`
 * using the repo's existing `esbuild` dependency (zero new packages).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(rootDir, "console", "dist");
const publicDir = path.join(rootDir, "console", "public");
const fontsSrcDir = path.join(rootDir, "assets", "fonts");
const fontsOutDir = path.join(outDir, "fonts");
const iconSrc = path.join(rootDir, "assets", "images", "icon.png");

const FONT_FILES = [
  "ChakraPetch-Regular.ttf",
  "ChakraPetch-Medium.ttf",
  "ChakraPetch-SemiBold.ttf",
  "ChakraPetch-Bold.ttf",
  "IBMPlexSans-Regular.ttf",
  "IBMPlexSans-Medium.ttf",
  "IBMPlexSans-SemiBold.ttf",
  "IBMPlexSans-Bold.ttf",
  "Cairo-Regular.ttf",
  "Cairo-SemiBold.ttf",
  "Cairo-Bold.ttf",
];

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(fontsOutDir, { recursive: true });

await build({
  entryPoints: [path.join(rootDir, "console", "src", "main.ts")],
  bundle: true,
  format: "esm",
  target: ["es2020"],
  platform: "browser",
  outfile: path.join(outDir, "app.js"),
  minify: true,
  sourcemap: false,
  logLevel: "info",
});

for (const file of fs.readdirSync(publicDir)) {
  fs.copyFileSync(path.join(publicDir, file), path.join(outDir, file));
}

fs.copyFileSync(iconSrc, path.join(outDir, "icon.png"));

for (const font of FONT_FILES) {
  const src = path.join(fontsSrcDir, font);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(fontsOutDir, font));
  }
}

console.log(`Built THE SYSTEM Chrome Control Panel -> ${outDir}`);
