import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const manifest = JSON.parse(await readFile(join(root, "skin-manifest.json"), "utf8"));
const releaseNotes = JSON.parse(await readFile(join(root, "release-notes.json"), "utf8"));
if (releaseNotes.version !== manifest.version || typeof releaseNotes.notes !== "string" || !releaseNotes.notes.trim()) {
  throw new Error(`Update release-notes.json for WorkFlow ${manifest.version} before packaging.`);
}
const zip = new JSZip();

async function addDir(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      await addDir(full);
    } else {
      zip.file(relative(dist, full), await readFile(full));
    }
  }
}

await addDir(dist);
zip.file("skin-manifest.json", JSON.stringify(manifest, null, 2));
const bytes = await zip.generateAsync({ type: "uint8array" });
const output = resolve(root, process.argv[2] ?? "workflow-skin.zip");
await writeFile(output, bytes);
console.log(`Created ${output} for ${manifest.id} ${manifest.version}`);
