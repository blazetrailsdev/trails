import "../constants.job-checkpoints.generated.js";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { ActiveJob } from "@blazetrails/activejob";
import { allOpenTransactions } from "../active-record.js";

function checkpointBang(this: object): unknown {
  if (allOpenTransactions().length > 0) {
    throw new ActiveJob.Continuation.CheckpointError(
      "Cannot checkpoint job with open transactions",
    );
  } else {
    return rbCallSuper(this, checkpointBang);
  }
}

export const JobCheckpoints = { checkpointBang };
