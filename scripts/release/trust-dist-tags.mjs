// Gives each package's GitHub Trusted Publisher the "Allow npm dist-tag"
// permission (`manageDistTags`), which `npm trust github` has no flag for.
// docs/releasing.md, "Dist-tags".
//
// Usage (through trust-dist-tags.sh, which finds npm's own install):
//   trust-dist-tags.sh [--check] [<pkg>...]     no <pkg>: every public package
//
// npm cannot edit a configuration, and refuses a second one matching the same
// workflow (E409), so each is deleted and recreated with the permission. The
// old one is written to a backup file first and put back if the create fails.
// A package with no configuration gets a new one. Every request needs 2FA;
// `npmCommand: "trust"` lets npm's approval page offer "skip for 5 minutes".
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";

const REPOSITORY = "blazetrailsdev/trails";
const WORKFLOW = "release.yml";
const PERMISSIONS = ["createPackage", "manageDistTags"];

const npmDir = process.env.NPM_DIR;
const { default: Npm } = await import(`${npmDir}/lib/npm.js`);
const { otplease } = (await import(`${npmDir}/lib/utils/auth.js`)).default;
const { default: npmFetch } = await import(
  `${npmDir}/node_modules/npm-registry-fetch/lib/index.js`
);

const args = process.argv.slice(2);
const check = args.includes("--check");
let names = args.filter((a) => !a.startsWith("--"));
if (names.length === 0) {
  for (const dir of await readdir("packages")) {
    const pkg = JSON.parse(
      await readFile(`packages/${dir}/package.json`, "utf8").catch(() => "{}"),
    );
    if (pkg.name && pkg.private !== true) names.push(pkg.name);
  }
  names.sort();
}

const npm = new Npm();
await npm.load();
const request = (uri, method, body) =>
  otplease(npm, npm.flatOptions, (opts) =>
    (method === "DELETE" ? npmFetch : npmFetch.json)(uri, {
      ...opts,
      npmCommand: "trust",
      method,
      ...(body && { body }),
    }),
  );
const trustUri = (name) => `/-/package/${name.replace("/", "%2f")}/trust`;
const isOurs = (config) =>
  config.type === "github" &&
  config.claims?.repository === REPOSITORY &&
  config.claims?.workflow_ref?.file === WORKFLOW;
const create = (name, config) =>
  request(trustUri(name), "POST", {
    type: config.type,
    claims: config.claims,
    permissions: config.permissions,
  });

const backupDir = "node_modules/.cache/release-trust-backups";
const without = [];
let failed = 0;
for (const name of names) {
  const configs = await request(trustUri(name), "GET");
  const ours = (Array.isArray(configs) ? configs : []).find(isOurs);
  if (ours && (ours.permissions ?? []).includes("manageDistTags")) continue;
  without.push(name);
  if (check) continue;
  try {
    if (!ours) {
      console.log(`${name}: no Trusted Publisher; adding one.`);
      await create(name, {
        type: "github",
        claims: { repository: REPOSITORY, workflow_ref: { file: WORKFLOW } },
        permissions: PERMISSIONS,
      });
      continue;
    }
    await mkdir(backupDir, { recursive: true });
    await writeFile(`${backupDir}/${name.replace("/", "__")}.json`, JSON.stringify(ours, null, 2));
    console.log(`${name}: replacing its Trusted Publisher with one that may move dist-tags.`);
    await request(`${trustUri(name)}/${encodeURIComponent(ours.id)}`, "DELETE");
    const permissions = [...new Set([...(ours.permissions ?? []), "manageDistTags"])];
    try {
      await create(name, { ...ours, permissions });
    } catch (error) {
      console.error(`${name}: create failed (${error.message}); restoring the old configuration.`);
      await create(name, ours);
      throw error;
    }
  } catch (error) {
    failed++;
    console.error(`${name}: ${error.message}`);
  }
}

if (check) {
  if (without.length) console.log(`Without "Allow npm dist-tag": ${without.join(" ")}`);
  else console.log(`Every package's Trusted Publisher may move dist-tags.`);
  process.exitCode = without.length ? 1 : 0;
} else {
  if (without.length && !failed)
    console.log(`Done. Publish within two days, or npm expires the new configurations.`);
  process.exitCode = failed ? 1 : 0;
}
