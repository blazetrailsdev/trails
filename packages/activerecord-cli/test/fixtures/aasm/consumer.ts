import type { Base } from "@blazetrails/activerecord";
import { Job } from "./job.js";
import { NightJob } from "./night-job.js";
import { WrittenJob } from "./written-job.js";

type Generated<T> = Omit<T, keyof Base | "constructor" | "log">;
type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Own<T> = { [K in keyof Generated<T>]: Generated<T>[K] };
export const sameMembers: Equal<Own<Job>, Own<WrittenJob>> = true;

const job = new Job();
export const run = job.run();
export const cleanUpBang = job.cleanUpBang("fast");
export const mayRun = job.mayRun();
export const isCleanedUp = job.isCleanedUp();
export const isReviewApproved = job.isReviewApproved();
export const approveReview = job.approveReviewWithoutValidationBang();
export const currentState = job.aasm("review").currentState;

export const running = Job.running();
export const reviewApproved = Job.where({ id: 1 }).reviewApproved();
export const approved = Job.approved();
export const stateRunning = Job.STATE_RUNNING;
export const stateReviewApproved = Job.STATE_REVIEW_APPROVED;
export const machine = Job.aasm();

const nightJob = new NightJob();
export const rejectReview = nightJob.rejectReview();
export const isReviewRejected = nightJob.isReviewRejected() || nightJob.isReviewApproved();
export const reviewRejected = NightJob.reviewRejected();

export function unawaitedGuards(): boolean {
  // @ts-expect-error a promise is always truthy
  if (job.mayRun()) return true;
  if (!job.mayRun()) return false;
  // @ts-expect-error a promise is always truthy
  return new WrittenJob().mayRun() ? true : false;
}

export function unknownNames(): unknown {
  // @ts-expect-error the name is not a literal
  return job.isPaused();
}
