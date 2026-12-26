// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, join, resolve } from "node:path"
import { build } from "vite"
import { buildCatalog, readTable, resolveTalentRatios } from "./catalog.mjs"

if (!process.argv[2]) throw new Error("Pass the path of the local Ysin repository")
const root = resolve(process.argv[2])
const src = join(root, "ysin/src")
const generated = resolve(import.meta.dirname, "../../src/generated")
const output = join(generated, "loadouts")
const { catalog, avatars } = buildCatalog(src, generated)
const data = join(root, "modified_data")
function tables(directory, parent = data) {
  return Object.fromEntries(
    readdirSync(join(parent, directory))
      .filter(file => /^\d+(-\d+)?\.json$/.test(file))
      .map(file => [basename(file, ".json"), readTable(join(parent, directory, file))]),
  )
}

const rules = {
  avatarIndex: avatars,
  characters: tables("Avatars"),
  weapons: tables("Weapons"),
  sets: readTable(join(data, "artifacts.json")),
  rotations: tables("skillCombination", join(root, "skillCombination")),
}
resolveTalentRatios(root, rules)
for (const profile of Object.values(catalog.profiles)) {
  profile.rotations = Object.keys(rules.rotations[profile.id] ?? {})
}
const virtual = "\0loadout-"
const adapters = new Set([
  "storage",
  "getJson",
  "defaultBuildContent",
  "defaultBuildHelper",
  "buildDataRemote",
  "customSkillCombinationStore",
])

await build({
  configFile: false,
  envDir: false,
  publicDir: false,
  logLevel: "warn",
  build: {
    target: "es2023",
    lib: {
      entry: join(import.meta.dirname, "engine.mjs"),
      formats: ["es"],
      fileName: () => "engine.mjs",
    },
    outDir: output,
    emptyOutDir: false,
    copyPublicDir: false,
  },
  plugins: [
    {
      name: "local-ysin",
      enforce: "pre",
      resolveId(id) {
        if (id === "ysin/rules") return `${virtual}rules`
        if (id.startsWith("ysin/"))
          return join(src, "pages/calculate", `${id.slice(5)}.js`).replaceAll("\\", "/")
        if (id.endsWith("/utils")) return `${virtual}rules`
        if (adapters.has(basename(id, ".js")))
          return join(import.meta.dirname, "offline.mjs").replaceAll("\\", "/")
      },
      load(id) {
        if (id === `${virtual}rules`)
          return Object.entries(rules)
            .map(
              ([key, value]) =>
                `export const ${key}=JSON.parse(${JSON.stringify(JSON.stringify(value))})`,
            )
            .join("\n")
        if (!id.startsWith(`${src.replaceAll("\\", "/")}/`) || !id.endsWith(".js")) return
        const source = readFileSync(id, "utf8")
        // Ysin's diagnostic at the start of artifact loading reads activeSetIds before initialization.
        const body = source
          .replace(/^\s*traceDefaultBuild\("task1:artifact-load:start".*$/m, "")
          // Zero is a valid ascension. The first entry in the source table is phase one.
          .replace("Number(playerData.ascension) || 1", "Number(playerData.ascension) || 0")
        return `const console = new Proxy({}, {get:()=>()=>{}})\n${body}`
      },
    },
  ],
})
mkdirSync(output, { recursive: true })
writeFileSync(join(output, "catalog.json"), JSON.stringify(catalog))
console.log(
  `Loaded ${Object.keys(catalog.profiles).length} presets and ${Object.values(catalog.profiles).reduce((n, p) => n + p.rotations.length, 0)} rotations`,
)
