import { Thread } from "@blazetrails/ruby-compat/thread";
import { SolidQueue } from "./solid-queue.js";

export const AppExecutor = {
  wrapInAppExecutor<T>(block: () => T): T | Promise<Awaited<T>> {
    if (SolidQueue.appExecutor) {
      return SolidQueue.appExecutor.wrap(block, { source: "application.solid_queue" });
    } else {
      return block();
    }
  },

  handleThreadError(error: unknown): unknown {
    SolidQueue.instrument("thread_error", { error: error });

    if (SolidQueue.onThreadError) {
      return SolidQueue.onThreadError.call(undefined, error);
    }
    return null;
  },

  createThread<R>(
    this: { name: string; handleThreadError(error: unknown): unknown },
    block: () => R,
  ): Thread<Promise<R>> {
    return new Thread(async () => {
      Thread.current().name = this.name;
      try {
        return await block();
      } catch (exception) {
        await this.handleThreadError(exception);
        throw exception;
      }
    });
  },
};
