import "../constants.job-checkpoints.generated.js";
import { any } from "@blazetrails/activesupport";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { ActiveJob } from "@blazetrails/activejob";
import { allOpenTransactions } from "../active-record.js";

export const JobCheckpoints = {
  checkpointBang(this: object): unknown {
    if (any(allOpenTransactions())) {
      throw new ActiveJob.Continuation.CheckpointError(
        "Cannot checkpoint job with open transactions",
      );
    } else {
      return rbCallSuper(this, JobCheckpoints.checkpointBang);
    }
  },
};
