import { constSet } from "./include.js";
import { RuntimeError } from "./runtime-error.js";
import { raiseIntoBody, runBody, type BlockedBody } from "./thread.js";

/**
 * Ruby's `Timeout` module (`vendor/ruby/v3.3.11/lib/timeout.rb:25`).
 *
 * @noRailsEquivalent PERMANENT
 */
export const Timeout = { name: "Timeout", timeout } as {
  readonly name: string;
  Error: typeof TimeoutError;
  timeout: typeof timeout;
};

/**
 * `Timeout.timeout` (`vendor/ruby/v3.3.11/lib/timeout.rb:169`). Ruby raises
 * into the thread running the block, whose `ensure` clauses run before
 * `timeout` returns. The request raises into the region the block is blocked
 * in (`Thread.blockingRegion`) and waits for it to unwind. A block awaiting
 * anything else cannot be interrupted, so it is left to settle unobserved and
 * raises when it next blocks.
 *
 * @noRailsEquivalent PERMANENT
 */
async function timeout<R>(
  sec: number | null,
  klass: (new (message: string) => Error) | null = null,
  message: string | null = null,
  block: (sec: number | null) => R | Promise<R>,
): Promise<R> {
  if (sec == null || sec === 0) return block(sec);

  message ??= "execution expired";

  const request: BlockedBody = { pending: null, unblock: null };
  let raised: { exc: Error } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const exc = new (klass ?? TimeoutError)(message);
      raised = { exc };
      if (!raiseIntoBody(request, exc)) reject(exc);
    }, sec * 1000);
  });
  try {
    const result = await Promise.race([runBody(request, () => block(sec)), expired]);
    if (raised) throw (raised as { exc: Error }).exc;
    return result;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ruby's `Timeout::Error` (`vendor/ruby/v3.3.11/lib/timeout.rb:36`), a
 * `RuntimeError`.
 *
 * @noRailsEquivalent PERMANENT
 */
class TimeoutError extends RuntimeError {}

TimeoutError.prototype.name = "Timeout::Error";

constSet(Timeout, "Error", TimeoutError);
