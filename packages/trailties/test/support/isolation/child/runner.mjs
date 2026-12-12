import { pathToFileURL } from "node:url";

const [, , file, testOpts] = process.argv;

const config = {
  root: process.cwd(),
  setupFiles: JSON.parse(process.env.ISOLATION_SETUP_FILES),
  testNamePattern: new RegExp(testOpts.replace(/^-t=/, "")),
  passWithNoTests: false,
  allowOnly: true,
  testTimeout: 0,
  hookTimeout: 0,
  retry: 0,
  maxConcurrency: 1,
  includeTaskLocation: false,
  sequence: { shuffle: false, concurrent: false, hooks: "stack", setupFiles: "list", seed: 0 },
};

process.env.NODE_OPTIONS = `--max-semi-space-size=64 --import ${new URL("hooks.mjs", import.meta.url).href}`;
globalThis.__vitest_worker__ = { config, filepath: file, environment: { name: "node" } };

const { expect } = await import("vitest");
const { startTests } = await import("@vitest/runner");

const [{ tasks, result }] = await startTests([file], {
  config,
  importFile: (path) => import(pathToFileURL(path).href),
  onBeforeTryTask(test) {
    expect.setState({ assertionCalls: 0, currentTestName: test.name, testPath: file });
  },
});

const ran = (list) => list.some((task) => (task.tasks ? ran(task.tasks) : task.result != null));
if (result?.errors?.length) console.error(...result.errors);
process.exit(ran(tasks) ? 0 : 1);
