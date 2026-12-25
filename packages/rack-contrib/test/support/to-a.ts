import type { RackBody } from "@blazetrails/rack";

export async function toA(body: RackBody): Promise<(string | Uint8Array)[]> {
  const chunks: (string | Uint8Array)[] = [];
  for await (const chunk of body) chunks.push(chunk);
  return chunks;
}
