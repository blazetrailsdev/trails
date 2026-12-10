import { expect } from "vitest";
const g = globalThis as { __hw?: boolean };
if (!g.__hw) {
  g.__hw = true;
  let fired = 0;
  setInterval(() => {
    const h = process.memoryUsage().heapUsed / 1048576;
    if (h > 1500 && fired < 3) {
      fired++;
      const s = expect.getState();
      process.stderr.write(
        `\nHEAPWATCH ${h | 0}MB pid=${process.pid} file=${s.testPath} test=${s.currentTestName}\n`,
      );
    }
  }, 100).unref();
}
