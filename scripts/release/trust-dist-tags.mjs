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
const unknown = args.filter((a) => a.startsWith("--") && a !== "--check");
if (unknown.length) {
  console.error(`Unknown option: ${unknown.join(" ")}. Usage: release:trust [--check] [<pkg>...]`);
  process.exit(1);
}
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
const isExpired = (error) => error?.code === "E404" && /\/-\/v1\/done/.test(error.message ?? "");
const hhmm = (date) => date.toISOString().slice(11, 16);
let approvals = 0;
const request = async (uri, method, body) => {
  for (let attempt = 0; ; attempt++) {
    const issued = new Date();
    console.log(`::release-time ${issued.toISOString().replace(/\.\d+Z$/, "Z")}`);
    try {
      return await otplease(npm, npm.flatOptions, (opts) =>
        (method === "DELETE" ? npmFetch : npmFetch.json)(uri, {
          ...opts,
          npmCommand: "trust",
          method,
          ...(body && { body }),
        }),
      );
    } catch (error) {
      if (!isExpired(error))
        throw new Error(String(error?.message ?? error).split("\n")[0], { cause: error });
      approvals++;
      if (attempt > 0) {
        throw Object.assign(
          new Error(`npm approval expired (link issued ${hhmm(issued)} UTC, ~5 min lifetime)`, {
            cause: error,
          }),
          { abort: true },
        );
      }
      console.log(`approval ${approvals} expired; asking again`);
    }
  }
};
const trustUri = (name) => `/-/package/${name.replace("/", "%2f")}/trust`;
const isOurs = (config) =>
  config.type === "github" &&
  config.claims?.repository === REPOSITORY &&
  config.claims?.workflow_ref?.file === WORKFLOW;
const create = (name, config) =>
  request(trustUri(name), "POST", [
    { type: config.type, claims: config.claims, permissions: config.permissions },
  ]);

const stateFile = process.env.TRUSTED_STATE;
const backupDir = "node_modules/.cache/release-trust-backups";
const without = [];
const failedNames = new Set();
const reached = new Set();
for (const name of names) {
  reached.add(name);
  try {
    const configs = await request(trustUri(name), "GET").catch((error) => {
      throw Object.assign(error, { abort: true });
    });
    const ours = (Array.isArray(configs) ? configs : []).find(isOurs);
    if (ours && (ours.permissions ?? []).includes("manageDistTags")) continue;
    without.push(name);
    if (check) continue;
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
    const backup = `${backupDir}/${name.replace("/", "__")}.json`;
    await writeFile(backup, JSON.stringify(ours, null, 2));
    console.log(`${name}: replacing its Trusted Publisher with one that may move dist-tags.`);
    await request(`${trustUri(name)}/${encodeURIComponent(ours.id)}`, "DELETE");
    const permissions = [...new Set([...(ours.permissions ?? []), "manageDistTags"])];
    try {
      await create(name, { ...ours, permissions });
    } catch (error) {
      console.error(`${name}: create failed (${error.message}); restoring the old configuration.`);
      try {
        await create(name, ours);
      } catch (restoreError) {
        throw new Error(
          `create failed (${error.message}) and restore failed (${restoreError.message}); the old configuration is in ${backup}, and the next run adds a new one`,
          { cause: restoreError },
        );
      }
      throw error;
    }
  } catch (error) {
    failedNames.add(name);
    console.error(`${name}: ${error.message}`);
    if (error.abort || error.cause?.abort) break;
  }
}

const confirmed = names.filter(
  (n) => reached.has(n) && !failedNames.has(n) && (!check || !without.includes(n)),
);
if (stateFile) {
  const known = (await readFile(stateFile, "utf8").catch(() => "")).split("\n").filter(Boolean);
  await mkdir(stateFile.replace(/\/[^/]*$/, ""), { recursive: true });
  await writeFile(
    stateFile,
    [...new Set([...known.filter((n) => !without.includes(n)), ...confirmed])].sort().join("\n") +
      "\n",
  );
}
const failed = failedNames.size;
if (check) {
  if (without.length) console.log(`Without "Allow npm dist-tag": ${without.join(" ")}`);
  else if (!failed) console.log(`Every package's Trusted Publisher may move dist-tags.`);
  process.exitCode = without.length || failed ? 1 : 0;
} else {
  if (without.length && !failed)
    console.log(`Done. Publish within two days, or npm expires the new configurations.`);
  process.exitCode = failed ? 1 : 0;
}
