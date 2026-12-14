#!/usr/bin/env node
import { fileURLToPath } from "node:url";

export const LABELS_STEP = "Read the PR's labels";

const POLL_MS = 5_000;
const NO_RUN_MS = 120_000;
const FORCE_CANCEL_MS = 180_000;
const GIVE_UP_MS = 600_000;

/**
 * What to do next for a label added at `labeledAt`. GitHub's times are whole
 * seconds, so a run that started in the label's second may have read the old
 * labels and is re-run.
 *
 * @param {object} input
 * @param {string} input.sha the head the label was added on
 * @param {string} input.labeledAt
 * @param {{ state: string, head: { sha: string, ref: string } }} input.pr
 * @param {{ id: number, status: string, head_branch: string, run_started_at: string }[]} input.runs
 *   the head's CI runs, newest first
 * @returns {{ action: "done" | "wait" | "rerun" | "cancel", reason: string, run?: number }}
 */
export function nextStep({ sha, labeledAt, pr, runs }) {
  if (pr.state !== "open") return { action: "done", reason: "the pull request is closed" };
  if (pr.head.sha !== sha) return { action: "done", reason: "a newer push reads the label itself" };
  const run = runs.find((r) => r.head_branch === pr.head.ref);
  if (!run) return { action: "wait", reason: "no CI run for this commit yet" };
  if (Date.parse(run.run_started_at) > Date.parse(labeledAt))
    return { action: "done", reason: `run ${run.id} started after the label`, run: run.id };
  if (run.status === "completed")
    return { action: "rerun", reason: `run ${run.id} predates the label`, run: run.id };
  return { action: "cancel", reason: `run ${run.id} is ${run.status}`, run: run.id };
}

/**
 * Whether a run's workflow reads the labels from the API. A re-run uses the
 * workflow file of the original run, and one from before ci-label.yml reads them
 * from the replayed payload, so re-running it would answer a green `CI` without
 * the label's lanes.
 *
 * @param {{ name: string, status: string, steps?: { name: string }[] }[]} jobs
 * @returns {boolean | null} null when the job that would read them has not started: it
 *   is still queued, was cancelled before it got a runner (`completed`, no steps), or
 *   the run has no jobs
 */
export function readsLabels(jobs) {
  const job = jobs.find(({ name }) => name === "Detect changed paths");
  if (job?.steps?.some(({ name }) => name === LABELS_STEP)) return true;
  return job?.status === "completed" && job.steps?.length > 0 ? false : null;
}

/**
 * Re-runs a PR's CI after an opt-in label is added (ci-label.yml).
 *
 * ci.yml does not trigger on `labeled`: GitHub cannot filter that event by
 * label name, so each review-cycle label would start a full run beside the one
 * the commit already has. Its `changes` job reads the labels from the API, so a
 * re-run of the commit's run picks the new one up, where the event payload
 * would replay the old set. A re-run also replaces the run's own `CI` check,
 * so the result from before the label does not stay green beside it.
 *
 * Polls until {@link nextStep} is done. A 403 "already running" means another
 * label's re-run has just started; a 409 means the run ended or is already being
 * cancelled.
 *
 * @param {object} input
 * @param {string} input.sha
 * @param {string} input.labeledAt
 * @param {string} input.number
 * @param {(method: string, path: string) => Promise<{ status: number, body: any }>} input.request
 * @param {(ms: number) => Promise<void>} input.sleep
 * @param {() => number} [input.now]
 * @param {(line: string) => void} [input.log]
 */
export async function rerunForLabel({
  sha,
  labeledAt,
  number,
  request,
  sleep,
  now = Date.now,
  log = console.log,
}) {
  const get = async (path) => {
    const { status, body } = await request("GET", path);
    if (status !== 200) throw new Error(`GET ${path} failed with ${status}: ${body?.message}`);
    return body;
  };
  const start = now();
  let cancelledAt = null;
  let forced = false;
  let rereads = null;
  while (now() - start < GIVE_UP_MS) {
    const pr = await get(`pulls/${number}`);
    const { workflow_runs: runs } = await get(
      `actions/workflows/ci.yml/runs?event=pull_request&head_sha=${sha}&per_page=50`,
    );
    const { action, reason, run } = nextStep({ sha, labeledAt, pr, runs });
    log(`${action}: ${reason}`);
    if (action === "done") return;
    if ((action === "rerun" || action === "cancel") && rereads === null) {
      const { jobs } = await get(`actions/runs/${run}/jobs?per_page=100`);
      rereads = readsLabels(jobs);
      if (rereads === false)
        throw new Error(
          `run ${run} does not read labels when re-run; push to this branch, which starts a run that does`,
        );
      if (rereads === null && action === "rerun")
        throw new Error(
          `run ${run} ended before its first job started, so its workflow version cannot be read; push to this branch, which starts a new run`,
        );
      if (rereads === null) {
        await sleep(POLL_MS);
        continue;
      }
    }
    if (action === "wait" && now() - start > NO_RUN_MS) throw new Error(`${reason}: push again`);
    if (action === "rerun") {
      const { status, body } = await request("POST", `actions/runs/${run}/rerun`);
      if (status === 201) return;
      if (status !== 403 || !/already running/i.test(body?.message ?? ""))
        throw new Error(
          `re-running ${run} failed with ${status}: ${body?.message}. Re-run it by hand; it reads the labels when it starts`,
        );
    }
    if (action === "cancel") {
      const force = cancelledAt !== null && !forced && now() - cancelledAt > FORCE_CANCEL_MS;
      if (cancelledAt === null || force) {
        const path = `actions/runs/${run}/${force ? "force-cancel" : "cancel"}`;
        const { status, body } = await request("POST", path);
        if (status !== 202 && status !== 409)
          throw new Error(`POST ${path} failed with ${status}: ${body?.message}`);
        forced = force;
        cancelledAt ??= now();
      }
    }
    await sleep(POLL_MS);
  }
  throw new Error(`no re-run after ${GIVE_UP_MS / 60_000} minutes`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { GH_TOKEN, REPO, PR_NUMBER, HEAD_SHA, LABELED_AT } = process.env;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const request = async (method, path) => {
    for (let attempt = 1; ; attempt++) {
      const response = await globalThis
        .fetch(`https://api.github.com/repos/${REPO}/${path}`, {
          method,
          headers: {
            authorization: `Bearer ${GH_TOKEN}`,
            accept: "application/vnd.github+json",
            "x-github-api-version": "2022-11-28",
          },
        })
        .catch(() => null);
      if (response !== null && response.status < 500)
        return { status: response.status, body: await response.json().catch(() => null) };
      if (attempt === 5) return { status: response?.status ?? 0, body: null };
      await sleep(2_000 * attempt);
    }
  };
  try {
    await rerunForLabel({
      sha: HEAD_SHA,
      labeledAt: LABELED_AT,
      number: PR_NUMBER,
      request,
      sleep,
    });
  } catch (error) {
    console.log(`::error::The label did not restart CI: ${error.message}`);
    process.exitCode = 1;
  }
}
