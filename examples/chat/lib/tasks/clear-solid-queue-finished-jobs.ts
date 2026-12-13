import { Job } from "@blazetrails/solid-queue";

export default (): Promise<void> => Job.clearFinishedInBatches({ sleepBetweenBatches: 0.3 });
