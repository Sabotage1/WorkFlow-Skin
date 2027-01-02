import { readFileSync } from "node:fs";
import { test as base } from "@playwright/test";

export * from "@playwright/test";
const manifest = JSON.parse(readFileSync(new URL("../skin-manifest.json", import.meta.url), "utf8"));
const release = JSON.parse(readFileSync(new URL("../release-notes.json", import.meta.url), "utf8"));

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route("https://api.github.com/repos/Sabotage1/WorkFlow-Skin/releases/**", (route) => route.fulfill({ json: {
      tag_name: `v${manifest.version}`, draft: false, prerelease: false,
      assets: [{ name: "workflow-skin.zip" }], body: release.notes
    } }));
    await use(page);
  }
});
