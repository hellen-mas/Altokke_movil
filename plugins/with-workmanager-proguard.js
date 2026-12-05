const { withDangerousMod } = require("expo/config-plugins");
const fs = require("node:fs/promises");
const path = require("node:path");

const WORKMANAGER_RULES = [
  "-keep class androidx.work.impl.WorkDatabase { *; }",
  "-keep class androidx.work.impl.WorkDatabase_Impl { *; }",
];

module.exports = function withWorkManagerProguard(config) {
  return withDangerousMod(config, ["android", async (modConfig) => {
    const rulesPath = path.join(
      modConfig.modRequest.platformProjectRoot,
      "app",
      "proguard-rules.pro"
    );
    let currentRules = "";

    try {
      currentRules = await fs.readFile(rulesPath, "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }

    const activeRules = new Set(
      currentRules.split(/\r?\n/).map((line) => line.split("#", 1)[0].trim().replace(/\s+/g, " "))
    );
    const missingRules = WORKMANAGER_RULES.filter((rule) => !activeRules.has(rule));
    if (missingRules.length > 0) {
      await fs.mkdir(path.dirname(rulesPath), { recursive: true });
      await fs.writeFile(
        rulesPath,
        `${currentRules.trimEnd()}\n# Room crea WorkDatabase_Impl por reflexión; R8 debe conservar su constructor.\n${missingRules.join("\n")}\n`,
        "utf8"
      );
    }

    return modConfig;
  }]);
};
