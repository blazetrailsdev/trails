import { describe, expect, it } from "vitest";
import { LABELS_STEP, nextStep, readsLabels, rerunForLabel } from "./rerun-for-label.mjs";

const labeledAt = "2026-12-13T10:00:05Z";
const pr = { state: "open", head: { sha: "abc", ref: "topic" } };
const run = (over = {}) => ({
  id: 7,
  status: "completed",
  head_branch: "topic",
  run_started_at: "2026-12-13T10:00:00Z",
  ...over,
});
const at = (over) => nextStep({ sha: "abc", labeledAt, pr, runs: [run()], ...over }).action;

describe("nextStep", () => {
  it("re-runs a finished run that predates the label and cancels one in progress", () => {
    expect(at({})).toBe("rerun");
    expect(at({ runs: [run({ status: "in_progress" })] })).toBe("cancel");
    expect(at({ runs: [run({ status: "queued" })] })).toBe("cancel");
  });

  it("leaves a run that started after the label, but not one in the same second", () => {
    expect(at({ runs: [run({ run_started_at: "2026-12-13T10:00:06Z" })] })).toBe("done");
    expect(at({ runs: [run({ run_started_at: labeledAt })] })).toBe("rerun");
  });

  it("leaves a closed pull request and a head that moved", () => {
    expect(at({ pr: { ...pr, state: "closed" } })).toBe("done");
    expect(at({ pr: { ...pr, head: { sha: "def", ref: "topic" } } })).toBe("done");
  });

  it("waits for this branch's run", () => {
    expect(at({ runs: [] })).toBe("wait");
    expect(at({ runs: [run({ head_branch: "other" })] })).toBe("wait");
  });
});

const detect = (status, ...steps) => ({
  name: "Detect changed paths",
  status,
  steps: steps.map((name) => ({ name })),
});

/** Runs the loop against a fake repository and answers the POSTs it made. */
async function drive({
  runs,
  post = () => ({ status: 201 }),
  jobs = () => [detect("completed", LABELS_STEP)],
}) {
  let clock = 0;
  const posts = [];
  const request = async (method, path) => {
    if (method === "POST") {
      posts.push(path);
      return post(path);
    }
    if (path.startsWith("pulls/")) return { status: 200, body: pr };
    if (path.includes("/jobs")) return { status: 200, body: { jobs: jobs(clock) } };
    return { status: 200, body: { workflow_runs: runs(clock) } };
  };
  const error = await rerunForLabel({
    sha: "abc",
    labeledAt,
    number: "1",
    request,
    sleep: async (ms) => void (clock += ms),
    now: () => clock,
    log: () => {},
  }).then(
    () => null,
    (e) => e.message,
  );
  return { posts, error };
}

describe("rerunForLabel", () => {
  it("cancels once, waits for the run to end, then re-runs it", async () => {
    const { posts, error } = await drive({
      runs: (t) => [run({ status: t < 20_000 ? "in_progress" : "completed" })],
      post: (path) => ({ status: path.endsWith("cancel") ? 202 : 201 }),
    });
    expect(error).toBeNull();
    expect(posts).toEqual(["actions/runs/7/cancel", "actions/runs/7/rerun"]);
  });

  it("forces the cancel of a run that does not stop", async () => {
    const { posts } = await drive({
      runs: (t) => [run({ status: t < 240_000 ? "in_progress" : "completed" })],
      post: (path) => ({ status: path.endsWith("cancel") ? 202 : 201 }),
    });
    expect(posts).toEqual([
      "actions/runs/7/cancel",
      "actions/runs/7/force-cancel",
      "actions/runs/7/rerun",
    ]);
  });

  it("stops when another label's re-run has started", async () => {
    const { posts, error } = await drive({
      runs: (t) => [run(t === 0 ? {} : { run_started_at: "2026-12-13T10:01:00Z" })],
      post: () => ({ status: 403, body: { message: "The workflow run is already running" } }),
    });
    expect(error).toBeNull();
    expect(posts).toEqual(["actions/runs/7/rerun"]);
  });

  it("refuses a run whose workflow reads the labels from the payload", async () => {
    const { posts, error } = await drive({
      runs: () => [run()],
      jobs: () => [detect("completed", "Set up job")],
    });
    expect(error).toContain("push to this branch");
    expect(posts).toEqual([]);
  });

  it("fails at once on an ended run whose first job never started", async () => {
    for (const jobs of [[detect("completed")], []]) {
      let polls = 0;
      const { posts, error } = await drive({
        runs: () => (polls++, [run()]),
        jobs: () => jobs,
      });
      expect(error).toContain("its workflow version cannot be read; push to this branch");
      expect(posts).toEqual([]);
      expect(polls).toBe(1);
    }
  });

  it("leaves a run alone until its first job has started", async () => {
    const { posts, error } = await drive({
      runs: (t) => [run({ status: t < 20_000 ? "in_progress" : "completed" })],
      jobs: (t) => (t < 10_000 ? [detect("queued")] : [detect("in_progress", LABELS_STEP)]),
      post: (path) => ({ status: path.endsWith("cancel") ? 202 : 201 }),
    });
    expect(error).toBeNull();
    expect(posts).toEqual(["actions/runs/7/cancel", "actions/runs/7/rerun"]);
    expect(readsLabels([detect("in_progress", "Set up job")])).toBeNull();
    expect(readsLabels([])).toBeNull();
  });

  it("fails when the re-run is refused or no run appears", async () => {
    const refused = { status: 403, body: { message: "Resource not accessible by integration" } };
    expect((await drive({ runs: () => [run()], post: () => refused })).error).toContain("403");
    expect((await drive({ runs: () => [] })).error).toContain("no CI run");
  });
});
