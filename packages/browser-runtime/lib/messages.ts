import { Mime } from "@blazetrails/rack";
import type { VirtualFs } from "./vfs.ts";

export const MESSAGES = "/tmp/letter-opener/";

export function messageFile(vfs: VirtualFs, path: string): string | null {
  const file = vfs.norm(path);
  return file.startsWith(MESSAGES) && vfs.get(file)?.kind === "file" ? file : null;
}

export function messageResponse(
  vfs: VirtualFs,
  pathname: string,
): { status: number; contentType: string; body: string | Uint8Array } {
  let file: string | null = null;
  try {
    file = messageFile(vfs, decodeURIComponent(pathname));
  } catch (e) {
    if (!(e instanceof URIError)) throw e;
  }
  if (file === null)
    return { status: 404, contentType: "text/plain; charset=utf-8", body: "No such message" };
  const type = Mime.mimeType(/\.[^./]+$/.exec(file)?.[0] ?? "", "application/octet-stream")!;
  return {
    status: 200,
    contentType: type.startsWith("text/") ? `${type}; charset=utf-8` : type,
    body: vfs.read(file),
  };
}
