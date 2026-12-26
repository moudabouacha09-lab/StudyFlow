const fs = require("fs");
const path = require("path");
const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins");

const GATEKEEPER_PERMISSIONS = [
  { name: "android.permission.PACKAGE_USAGE_STATS", toolsIgnore: "ProtectedPermissions" },
  { name: "android.permission.SYSTEM_ALERT_WINDOW" },
  { name: "android.permission.QUERY_ALL_PACKAGES", toolsIgnore: "QueryAllPackagesPermission" },
  { name: "android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" },
  { name: "android.permission.POST_NOTIFICATIONS" },
];

const PROGUARD_KEEP_RULE = "-keep class space.manus.study.gatekeeper.** { *; }";

/**
 * Expo config plugin for THE SYSTEM Gatekeeper (Android app-lock).
 * Injects required permissions, package visibility <queries>, and ProGuard keep rules.
 * Service, LockActivity, and optional DeviceAdminReceiver live inside modules/system-gatekeeper.
 */
function withSystemGatekeeper(config) {
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$ = manifest.$ || {};
    if (!manifest.$["xmlns:tools"]) {
      manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
    }

    manifest["uses-permission"] = manifest["uses-permission"] || [];
    for (const perm of GATEKEEPER_PERMISSIONS) {
      const existing = manifest["uses-permission"].find(
        (entry) => entry?.$?.["android:name"] === perm.name,
      );
      if (existing) {
        if (perm.toolsIgnore && !existing.$["tools:ignore"]) {
          existing.$["tools:ignore"] = perm.toolsIgnore;
        }
      } else {
        const attrs = { "android:name": perm.name };
        if (perm.toolsIgnore) {
          attrs["tools:ignore"] = perm.toolsIgnore;
        }
        manifest["uses-permission"].push({ $: attrs });
      }
    }

    // Ensure launcher query intent exists for Android 11+ package visibility.
    manifest.queries = manifest.queries || [];
    if (manifest.queries.length === 0) {
      manifest.queries.push({ intent: [] });
    }
    const queryBlock = manifest.queries[0];
    queryBlock.intent = queryBlock.intent || [];
    const hasLauncherQuery = queryBlock.intent.some(
      (i) =>
        i?.action?.[0]?.$?.["android:name"] === "android.intent.action.MAIN" &&
        i?.category?.[0]?.$?.["android:name"] === "android.intent.category.LAUNCHER",
    );
    if (!hasLauncherQuery) {
      queryBlock.intent.push({
        action: [{ $: { "android:name": "android.intent.action.MAIN" } }],
        category: [{ $: { "android:name": "android.intent.category.LAUNCHER" } }],
      });
    }

    return cfg;
  });

  config = withDangerousMod(config, [
    "android",
    async (cfg) => {
      const proguardPath = path.join(
        cfg.modRequest.platformProjectRoot,
        "app",
        "proguard-rules.pro",
      );
      if (fs.existsSync(proguardPath)) {
        const content = fs.readFileSync(proguardPath, "utf8");
        if (!content.includes(PROGUARD_KEEP_RULE)) {
          fs.writeFileSync(
            proguardPath,
            `${content.trimEnd()}\n\n# THE SYSTEM Gatekeeper native module\n${PROGUARD_KEEP_RULE}\n`,
            "utf8",
          );
        }
      }
      return cfg;
    },
  ]);

  return config;
}

module.exports = withSystemGatekeeper;
