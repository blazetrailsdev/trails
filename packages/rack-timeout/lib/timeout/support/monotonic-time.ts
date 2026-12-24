import { Time } from "@blazetrails/date";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { Process } from "@blazetrails/ruby-compat/process";
import { RUBY_PLATFORM } from "@blazetrails/ruby-compat/ruby-platform";

const mutex = new Mutex();
let lastTime = Time.now().toF();

export function fsecsMono(): number {
  return Process.clockGettime(Process.CLOCK_MONOTONIC);
}

export function fsecsJava(): number {
  const { java } = globalThis as unknown as {
    java: { lang: { System: { nanoTime(): number } } };
  };
  return java.lang.System.nanoTime() / 1_000_000_000.0;
}

export function fsecsRuby(): number {
  const now = Time.now().toF();
  return mutex.synchronize(() => (lastTime = lastTime < now ? now : lastTime + 1e-6)) as number;
}

export const MonotonicTime = { fsecsMono, fsecsJava, fsecsRuby, fsecs: fsecsRuby };

switch (true) {
  case "CLOCK_MONOTONIC" in Process:
    MonotonicTime.fsecs = fsecsMono;
    break;
  case RUBY_PLATFORM() === "java":
    MonotonicTime.fsecs = fsecsJava;
    break;
}
