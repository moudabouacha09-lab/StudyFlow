/**
 * react-native-css-interop pre-creates .cache/*.js for native platforms but not web.css.
 * Metro asks for SHA-1 of web.css before the transformer runs → static export (Vercel/CI) fails.
 * Touching a placeholder lets the real CSS be written in getTransformOptions.
 */
const fs = require("fs");
const path = require("path");

const cacheDir = path.join(
  __dirname,
  "..",
  "node_modules",
  "react-native-css-interop",
  ".cache",
);
const webCss = path.join(cacheDir, "web.css");

fs.mkdirSync(cacheDir, { recursive: true });
// Always ensure the file exists before Metro hashes it (CI has a clean node_modules each time).
fs.writeFileSync(webCss, "/* placeholder until NativeWind writes web CSS */\n");
