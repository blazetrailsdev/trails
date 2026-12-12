import { pathToFileURL } from "node:url";

const [, , file, pattern] = process.argv;
const root = process.cwd();

const config = {
  root,
  setupFiles: [
    "packages/vitest-matchers/lib/setup.ts",
    "packages/activesupport/lib/testing/autorun.ts",
    "packages/activesupport/test/support/test-setup-abstract-unit.ts",
    "packages/arel/test/support/test-setup-engine.ts",
    "packages/actionview/test/support/setup-compile-template.ts",
    "packages/nokogiri/test/support/setup-extension.ts",
    "packages/mail/test/support/setup-unicode-tables.ts",
    "packages/trailties/test/abstract-unit.ts",
  ].map((path) => `${root}/${path}`),
  testNamePattern: new RegExp(pattern),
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
