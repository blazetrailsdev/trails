/** The files that differ from the template: a changed or new file's text, or `null` for a deleted one. */
export type Changes = Record<string, string | null>;

export function applyChanges(
  template: Record<string, string>,
  changes: Changes,
): Record<string, string> {
  const files = { ...template };
  for (const [path, text] of Object.entries(changes)) {
    if (text === null) delete files[path];
    else files[path] = text;
  }
  return files;
}

/** Whether a path names a file the editor can hold: absolute, with no `..` step and no trailing slash. */
export function isFilePath(path: string): boolean {
  return (
    path.startsWith("/") &&
    !path.endsWith("/") &&
    path.split("/").every((part, i) => i === 0 || (part !== "" && part !== ".."))
  );
}

async function pipe(bytes: Uint8Array, through: CompressionStream | DecompressionStream) {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(through);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function decodeChanges(text: string): Promise<Changes> {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  const packed = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const json = await pipe(packed, new DecompressionStream("deflate-raw"));
  const changes: unknown = JSON.parse(new TextDecoder().decode(json));
  if (typeof changes !== "object" || changes === null || Array.isArray(changes)) {
    throw new Error("not a set of files");
  }
  for (const [path, value] of Object.entries(changes)) {
    if (!isFilePath(path) || (value !== null && typeof value !== "string")) {
      throw new Error("not a set of files");
    }
  }
  return changes as Changes;
}
