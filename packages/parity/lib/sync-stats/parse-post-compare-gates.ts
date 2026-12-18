/**
 * Split the `post_compare_gates` step log (`post-compare-gates.ts`, which runs
 * several gates in one process) into one entry per gate, keyed by the gate's
 * script name. Each gate prints `--- <script> ---`, its own output, then
 * `<script>: passed in 1.2s` or `<script>: FAILED (exit 1) in 1.2s`.
 *
 * Hard rules: no node:* imports, no process.*, no I/O.
 */
export interface PostCompareGate {
  passed: boolean;
  seconds: number;
  output: string;
}

export function parsePostCompareGates(stepLog: string): Map<string, PostCompareGate> {
  const gates = new Map<string, PostCompareGate>();
  const lines = stepLog.split("\n");
  let name: string | null = null;
  let body: string[] = [];
  for (const line of lines) {
    const start = /^--- (\S+\.ts) ---$/.exec(line);
    if (start) {
      name = start[1];
      body = [];
      continue;
    }
    const end = /^(\S+\.ts): (passed|FAILED \(exit \d+\)) in ([\d.]+)s$/.exec(line);
    if (end && end[1] === name) {
      gates.set(name, {
        passed: end[2] === "passed",
        seconds: Number(end[3]),
        output: body.join("\n"),
      });
      name = null;
      continue;
    }
    if (name !== null) body.push(line);
  }
  return gates;
}
