#!/usr/bin/env node
import { fileURLToPath } from "node:url";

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
  while (now() - start < GIVE_UP_MS) {
    const pr = await get(`pulls/${number}`);
    const { workflow_runs: runs } = await get(
      `actions/workflows/ci.yml/runs?event=pull_request&head_sha=${sha}&per_page=50`,
    );
    const { action, reason, run } = nextStep({ sha, labeledAt, pr, runs });
    log(`${action}: ${reason}`);
    if (action === "done") return;
    if (action === "wait" && now() - start > NO_RUN_MS) throw new Error(`${reason}: push again`);
    if (action === "rerun") {
      const { status, body } = await request("POST", `actions/runs/${run}/rerun`);
      if (status === 201) return;
      if (status !== 403 || !/already running/i.test(body?.message ?? ""))
        throw new Error(`re-running ${run} failed with ${status}: ${body?.message}`);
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
    console.log(
      `::error::The label did not restart CI: ${error.message}. Re-run the CI workflow by hand; it reads the labels when it starts.`,
    );
    process.exitCode = 1;
  }
}
