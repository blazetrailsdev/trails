import { aryCount, flatten } from "@blazetrails/ruby-compat/array";
import { groupBy } from "@blazetrails/ruby-compat/enumerable";
import { toF } from "@blazetrails/ruby-compat/numeric";
import { rbObjRespondTo, rbObjSingletonClass } from "@blazetrails/ruby-compat/object";
import { EnqueueError, type EnqueuingJob, type QueueAdapterLike } from "./enqueuing.js";
import { ActiveJob } from "./namespaces.js";

let _verboseEnqueueLogs: boolean;

export function verboseEnqueueLogs(): boolean {
  return _verboseEnqueueLogs;
}

export function setVerboseEnqueueLogs(verboseEnqueueLogs: boolean): void {
  _verboseEnqueueLogs = verboseEnqueueLogs;
}

Object.assign(ActiveJob, { verboseEnqueueLogs, setVerboseEnqueueLogs });
setVerboseEnqueueLogs(false);

export async function performAllLater(...jobs: unknown[]): Promise<null> {
  jobs.splice(0, jobs.length, ...flatten(jobs));
  for (const [queueAdapter, adapterJobs] of groupBy(
    jobs as EnqueuingJob[],
    (job) => job.queueAdapter as QueueAdapterLike,
  )) {
    await ActiveJob.instrumentEnqueueAll(queueAdapter, adapterJobs, async () => {
      if (rbObjRespondTo(queueAdapter, "enqueueAll")) {
        return await queueAdapter.enqueueAll!(adapterJobs);
      } else {
        for (const job of adapterJobs) {
          try {
            job.successfullyEnqueued = false;
            job.enqueueError = null;
            if (job.scheduledAt != null && job.scheduledAt !== false) {
              await queueAdapter.enqueueAt(job, toF(job.scheduledAt));
            } else {
              await queueAdapter.enqueue(job);
            }
            job.successfullyEnqueued = true;
          } catch (e) {
            if (!(e instanceof EnqueueError)) throw e;
            job.enqueueError = e;
          }
        }
        // eslint-disable-next-line blazetrails/ruby-compat-native-required -- isSuccessfullyEnqueued answers unknown, which count_iter_i reads with Ruby truthiness
        return aryCount(adapterJobs, (job) => job.isSuccessfullyEnqueued());
      }
    });
  }
  return null;
}
Object.assign(rbObjSingletonClass(ActiveJob).prototype, { performAllLater });
