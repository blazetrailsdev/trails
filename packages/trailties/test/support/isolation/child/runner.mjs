import { flushCompileCache } from "node:module";
import { pathToFileURL } from "node:url";

const [, , file, testOpts] = process.argv;
const pattern = (opts) => new RegExp(opts.replace(/^-t=/, ""));
const startEnv = { ...process.env };
let opts = testOpts;

const config = {
  root: process.cwd(),
  setupFiles: JSON.parse(process.env.ISOLATION_SETUP_FILES),
  testNamePattern: testOpts && pattern(testOpts),
  passWithNoTests: false,
  allowOnly: true,
  testTimeout: 0,
  hookTimeout: 0,
  retry: 0,
  maxConcurrency: 1,
  includeTaskLocation: false,
  sequence: { shuffle: false, concurrent: false, hooks: "stack", setupFiles: "list", seed: 0 },
};

const nodeOptions = (inherited) =>
  [inherited, "--max-semi-space-size=64", `--import ${new URL("hooks.mjs", import.meta.url).href}`]
    .filter(Boolean)
    .join(" ");
process.env.NODE_OPTIONS = nodeOptions(process.env.NODE_OPTIONS);
const worker = {
  config,
  filepath: file,
  environment: { name: "node" },
  ctx: { concurrencyId: 1, workerId: 1 },
};
globalThis.__vitest_worker__ = worker;

const { expect, TestRunner } = await import("vitest");
const { startTests } = await import("vitest/internal/browser");

function only(namePattern, task) {
  if (task.type === "test") {
    if (!namePattern.test(task.fullTestName)) task.mode = "skip";
    return;
  }
  for (const child of task.tasks) only(namePattern, child);
  if (task.mode === "run" && task.tasks.every(({ mode }) => mode !== "run")) task.mode = "skip";
}

function drained() {
  return new Promise((resolve) => {
    const giveUp = setTimeout(resolve, 5000, false).unref();
    process.once("beforeExit", () => {
      clearTimeout(giveUp);
      resolve(true);
    });
  });
}

async function serve(files) {
  if (files.some(({ result }) => result?.state === "fail")) process.exit(1);
  const { hasForeignThread, serveForks } = await import("./fork.mjs");
  const { saveCache } = await import("./hooks.mjs");
  const { setEnv } = await import("@blazetrails/ruby-compat/process-adapter");
  const { kernelSrand } = await import("@blazetrails/ruby-compat/kernel-rand");
  saveCache();
  flushCompileCache();

  if (!(await drained()) || hasForeignThread()) process.exit(1);
  const { env, cwd, execArgv, testOpts } = serveForks();
  kernelSrand();
  for (const key of new Set([...Object.keys(startEnv), ...Object.keys(env)]))
    if (env[key] !== startEnv[key]) setEnv(key, env[key]);
  setEnv("NODE_OPTIONS", nodeOptions(env.NODE_OPTIONS));
  process.execArgv = execArgv;
  if (cwd !== process.cwd()) process.chdir(cwd);
  opts = testOpts;
  for (const suite of files) only(pattern(opts), suite);
}

const [suite] = await startTests([file], {
  config,
  importFile: (path) => import(pathToFileURL(path).href),
  onCollected: testOpts === undefined ? serve : undefined,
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
if (!ran && failed.length === 0) console.error(`No test in ${file} matches ${opts}`);
process.exit(ran && failed.length === 0 ? 0 : 1);
