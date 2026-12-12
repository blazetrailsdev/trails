import type { WaitStatus } from "./child-process-adapter.js";
import { Errno } from "./errno.js";

/**
 * The children `rb_waitpid` (`vendor/ruby/v3.3.11/process.c:1269`) can still wait for.
 *
 * @noRailsEquivalent PERMANENT
 */
export const children = new Set<number>();
/**
 * The children that exited and `rb_waitpid` (`vendor/ruby/v3.3.11/process.c:1269`) has
 * not reaped yet.
 *
 * @noRailsEquivalent PERMANENT
 */
export const terminated: WaitStatus[] = [];

/**
 * `waitpid(-1, WNOHANG)` (`rb_waitpid`, `vendor/ruby/v3.3.11/process.c:1269`):
 * the next child that exited, `null` while every child is still running, and
 * `Errno::ECHILD` with no child left.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_waitpid`.
 */
export function rbWaitpidNohang(): WaitStatus | null {
  const status = terminated.shift();
  if (status !== undefined) {
    children.delete(status.pid!);
    return status;
  }
  if (children.size === 0) throw new Errno.ECHILD();
  return null;
}

const exited: (() => void)[] = [];

/**
 * Wakes every {@link rbWaitpidWait} caller after a child exits, as `waitpid(2)`
 * returns to a blocked `rb_waitpid` (`vendor/ruby/v3.3.11/process.c:1269`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_waitpid`.
 */
export function rbChildExited(): void {
  for (const wake of exited.splice(0)) wake();
}

/**
 * `waitpid(pid, WNOHANG)` (`rb_waitpid`, `vendor/ruby/v3.3.11/process.c:1269`):
 * the child `pid` once it exited, `null` while it is still running, and
 * `Errno::ECHILD` where `pid` is not a child left to wait for.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_waitpid`.
 */
export function rbWaitpidPidNohang(pid: number): WaitStatus | null {
  const index = terminated.findIndex((status) => status.pid === pid);
  if (index !== -1) {
    children.delete(pid);
    return terminated.splice(index, 1)[0];
  }
  if (!children.has(pid)) throw new Errno.ECHILD();
  return null;
}

/**
 * `waitpid(pid, 0)` (`rb_waitpid`, `vendor/ruby/v3.3.11/process.c:1269`),
 * which blocks until the child `pid` exits: here, a promise that settles then.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_waitpid`.
 */
export async function rbWaitpidWait(pid: number): Promise<WaitStatus> {
  const blocked = setInterval(() => {}, 0x7fffffff);
  try {
    for (;;) {
      const status = rbWaitpidPidNohang(pid);
      if (status !== null) return status;
      await new Promise<void>((resolve) => exited.push(resolve));
    }
  } finally {
    clearInterval(blocked);
  }
}
