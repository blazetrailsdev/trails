import { expect, vi } from "vitest";

export async function captureErr(block: () => unknown): Promise<string> {
  const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  try {
    await block();
    return spy.mock.calls.map(([chunk]) => String(chunk)).join("");
  } finally {
    spy.mockRestore();
  }
}

export async function assertOutput(
  stdout: RegExp | null,
  stderr: RegExp | null,
  block: () => unknown,
): Promise<void> {
  const err = await captureErr(block);
  if (stdout) expect.unreachable("the pagy tests assert on stderr only");
  if (stderr) expect(err).toMatch(stderr);
}
