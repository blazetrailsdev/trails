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

process.env.NODE_OPTIONS = [
  process.env.NODE_OPTIONS,
  "--max-semi-space-size=64",
  `--import ${new URL("hooks.mjs", import.meta.url).href}`,
]
  .filter(Boolean)
  .join(" ");
const worker = {
  config,
  filepath: file,
  environment: { name: "node" },
  ctx: { concurrencyId: 1, workerId: 1 },
};
globalThis.__vitest_worker__ = worker;

const { expect, TestRunner } = await import("vitest");
const { startTests } = await import("vitest/internal/browser");

const [suite] = await startTests([file], {
  config,
  importFile: (path) => import(pathToFileURL(path).href),
  onBeforeRunSuite(suite) {
    worker.current = suite;
  },
  onAfterRunSuite(suite) {
    worker.current = suite.suite || suite.file;
  },
  onBeforeRunTask(test) {
    worker.current = test;
  },
  onAfterRunTask(test) {
    worker.current = test.suite || test.file;
  },
  runTask: (test) =>
    (TestRunner.prototype.runTask ?? ((task) => TestRunner.getTestFn(task)()))(test),
  onBeforeTryTask(test) {
    expect.setState({
      assertionCalls: 0,
      isExpectingAssertions: false,
      isExpectingAssertionsError: null,
      expectedAssertionsNumber: null,
      expectedAssertionsNumberErrorGen: null,
      currentTestName: test.name,
      testPath: file,
    });
  },
  onAfterTryTask() {
    const state = expect.getState();
    if (
      state.expectedAssertionsNumber !== null &&
      state.assertionCalls !== state.expectedAssertionsNumber
    )
      throw state.expectedAssertionsNumberErrorGen();
    if (state.isExpectingAssertions && state.assertionCalls === 0)
      throw state.isExpectingAssertionsError;
  },
});

const flatten = (task) => [task, ...(task.tasks ?? []).flatMap(flatten)];
const tasks = flatten(suite);
const failed = tasks.filter(({ result }) => result?.state === "fail");
for (const { result } of failed)
  for (const error of result.errors ?? []) console.error(error.stack ?? error.message);
const ran = tasks.some((task) => task.type === "test" && task.result != null);
if (!ran && failed.length === 0) console.error(`No test in ${file} matches ${testOpts}`);
process.exit(ran && failed.length === 0 ? 0 : 1);
