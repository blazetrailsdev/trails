/* global fetch */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createServer } from "vite";
import { Handler } from "@blazetrails/rackup";
import { TopLevel } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";
import { Registry } from "@blazetrails/zeitwerk";
import { stringify } from "yaml";

const root = process.argv[2];
const VIRTUAL = "virtual:trails/autoload";
const spike = { entryRuns: 0, hotUpdates: [], hostImport: (url) => import(url) };
globalThis.__spike = spike;

async function appFiles(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await appFiles(full)));
    else if (entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

const plugin = {
  name: "trails-spike",
  resolveId: (id) => (id === VIRTUAL ? `\0${VIRTUAL}` : undefined),
  async load(id) {
    if (id !== `\0${VIRTUAL}`) return undefined;
    const rows = (await appFiles(join(root, "app"))).map(
      (file) => `  ${JSON.stringify(file)}: () => import(${JSON.stringify(file)}),`,
    );
    return `export default {\n${rows.join("\n")}\n};\n`;
  },
  hotUpdate(options) {
    if (this.environment.name !== "ssr") return undefined;
    spike.hotUpdates.push(options.file);
    return [];
  },
  configureServer(server) {
    return () =>
      server.middlewares.use((req, res, next) => spike.handler.service(req, res).catch(next));
  },
};

const until = async (predicate) => {
  for (let i = 0; i < 200 && !predicate(); i++) await new Promise((r) => setTimeout(r, 25));
  return predicate();
};

const result = {};
const testEnv = join(root, "config/environments/test.ts");
await writeFile(
  testEnv,
  (await readFile(testEnv, "utf8")).replace("enableReloading = false", "enableReloading = true"),
);
const server = await createServer({
  root,
  configFile: false,
  appType: "custom",
  logLevel: "silent",
  server: {
    host: "127.0.0.1",
    port: 0,
    watch: { ignored: [`${root}/log/**`, `${root}/tmp/**`, `${root}/db/**`, `${root}/storage/**`] },
  },
  environments: { ssr: { resolve: { external: true } } },
  plugins: [plugin],
});
try {
  await server.listen();
  const ssr = server.environments.ssr;
  const runner = ssr.runner;

  const started = performance.now();
  await runner.import("/config/spike-entry.ts");
  result.bootMs = Math.round(performance.now() - started);
  spike.handler = new (await Handler.get("node"))(Trails.application);
  const { port } = server.httpServer.address();
  const response = await fetch(`http://127.0.0.1:${port}/setting`);
  result.request = { status: response.status, body: await response.text() };

  result.identity = {
    Trails: spike.inner.Trails === Trails,
    TopLevel: spike.inner.TopLevel === TopLevel,
    Registry: spike.inner.Registry === Registry,
    yaml: spike.inner.stringify === stringify,
  };

  let oldPost = new WeakRef(TopLevel.Post);
  let oldRecord = new WeakRef(TopLevel.ApplicationRecord);
  const recordFile = join(root, "app/models/application-record.ts");
  const source = await readFile(recordFile, "utf8");
  await writeFile(recordFile, source.replace("static {", "static spikeEdited = true;\n  static {"));
  result.hotUpdateSeen = await until(() => spike.hotUpdates.includes(recordFile));
  result.entryRunsAfterEdit = spike.entryRuns;

  const under = (id) => id?.startsWith(join(root, "app/"));
  for (const mod of ssr.moduleGraph.idToModuleMap.values()) {
    if (under(mod.id)) ssr.moduleGraph.invalidateModule(mod);
  }
  for (const node of [...runner.evaluatedModules.idToModuleMap.values()]) {
    if (under(node.id)) runner.evaluatedModules.invalidateModule(node);
  }
  await Trails.application.reloader.reloadBang();
  const exported = await runner.import(join(root, "app/models/post.ts"));
  result.reload = {
    newPost: TopLevel.Post !== oldPost.deref(),
    seatedIsExported: TopLevel.Post === exported.Post,
    superclassEdited:
      Object.getPrototypeOf(TopLevel.Post) === TopLevel.ApplicationRecord &&
      TopLevel.ApplicationRecord.spikeEdited === true,
    zeitwerkIds: [...runner.evaluatedModules.idToModuleMap.keys()].filter((id) =>
      id.includes("zeitwerk="),
    ),
    entryRuns: spike.entryRuns,
  };
  for (let i = 0; i < 10 && (oldPost.deref() || oldRecord.deref()); i++) {
    await new Promise((r) => setTimeout(r, 10));
    globalThis.gc();
  }
  result.reload.oldCollected = oldPost.deref() === undefined && oldRecord.deref() === undefined;

  await writeFile(
    join(root, "config/counter.ts"),
    "const spike = (globalThis as any).__spike;\nspike.counter = (spike.counter ?? 0) + 1;\nexport {};\n",
  );
  for (const query of ["?1", "?2", "?2"]) await runner.import(`/config/counter.ts${query}`);
  result.freshUrlEvaluations = spike.counter;
} finally {
  await server.close();
}

await writeFile(
  join(root, "autoload.spike.test.ts"),
  `import table from "${VIRTUAL}";\nimport { expect, it } from "vitest";\nit("sees the table", () => {\n  expect(Object.keys(table)).toContain(${JSON.stringify(join(root, "app/models/post.ts"))});\n});\n`,
);
const { startVitest } = await import("vitest/node");
const vitest = await startVitest(
  "test",
  ["autoload.spike.test.ts"],
  { root, config: false, run: true, watch: false, reporters: [] },
  { plugins: [plugin] },
);
result.vitestFailed = vitest.state.getCountOfFailedTests();
result.vitestFiles = vitest.state.getFiles().length;
await vitest.close();

process.stdout.write(`${JSON.stringify(result)}\n`);
process.exit(0);
