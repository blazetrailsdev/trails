/** A request or response over a share's channel: a JSON head, then 16 KB binary chunks. */
export type Head =
  | { t: "req"; id: number; method: string; url: string; headers: [string, string][]; size: number }
  | { t: "res"; id: number; status: number; headers: [string, string][]; size: number }
  | { t: "ws"; id: number; url: string; protocols: string[]; size: -1 }
  | { t: "wsf"; id: number; frame: SocketFrame; size: -1 }
  | { t: "end" };

/** A WebSocket frame on a guest's Action Cable socket, carried over the share's channel. */
export type SocketFrame =
  | { type: "open"; protocol: string | undefined }
  | { type: "message"; data: string }
  | { type: "close"; code: number; reason: string };

export function sendSocket(
  channel: RTCDataChannel,
  head: Omit<Extract<Head, { t: "ws" }>, "size"> | Omit<Extract<Head, { t: "wsf" }>, "size">,
): void {
  channel.send(JSON.stringify({ ...head, size: -1 }));
}

export type Exchange = Extract<Head, { id: number }> & { body: Uint8Array | null };

const CHUNK = 16 * 1024;
const HIGH_WATER = 1024 * 1024;

export async function send(
  channel: RTCDataChannel,
  head: Omit<Extract<Head, { t: "req" }>, "size"> | Omit<Extract<Head, { t: "res" }>, "size">,
  body: Uint8Array | null,
): Promise<void> {
  channel.send(JSON.stringify({ ...head, size: body?.byteLength ?? -1 }));
  if (!body) return;
  for (let at = 0; at < body.byteLength; at += CHUNK) {
    if (channel.bufferedAmount > HIGH_WATER) {
      channel.bufferedAmountLowThreshold = HIGH_WATER / 4;
      await new Promise((resolve) =>
        channel.addEventListener("bufferedamountlow", resolve, { once: true }),
      );
    }
    const part = body.subarray(at, at + CHUNK);
    const frame = new Uint8Array(4 + part.byteLength);
    new DataView(frame.buffer).setUint32(0, head.id);
    frame.set(part, 4);
    channel.send(frame);
  }
}

/** Assembles each exchange from its head and chunks, and hands it to `onExchange`. */
export function receive(
  channel: RTCDataChannel,
  onExchange: (exchange: Exchange) => void,
  onEnd: () => void,
): void {
  channel.binaryType = "arraybuffer";
  const open = new Map<number, { head: Exchange; at: number }>();
  channel.addEventListener("message", (event: MessageEvent<string | ArrayBuffer>) => {
    if (typeof event.data === "string") {
      const head = JSON.parse(event.data) as Head;
      if (head.t === "end") return onEnd();
      if (head.size < 0) return onExchange({ ...head, body: null });
      const exchange = { ...head, body: new Uint8Array(head.size) };
      if (head.size === 0) return onExchange(exchange);
      open.set(head.id, { head: exchange, at: 0 });
      return;
    }
    const id = new DataView(event.data).getUint32(0);
    const pending = open.get(id);
    if (!pending) return;
    const part = new Uint8Array(event.data, 4);
    pending.head.body!.set(part, pending.at);
    pending.at += part.byteLength;
    if (pending.at >= pending.head.body!.byteLength) {
      open.delete(id);
      onExchange(pending.head);
    }
  });
}

/** Waits for ICE gathering to finish, so one offer and one answer carry every candidate. */
export async function gathered(pc: RTCPeerConnection): Promise<string> {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 5000);
    const done = () => pc.iceGatheringState === "complete" && resolve();
    pc.addEventListener("icegatheringstatechange", done);
    done();
  });
  return JSON.stringify(pc.localDescription);
}

export const signaling: string | undefined = import.meta.env.VITE_SHARE_SIGNALING_URL;

/**
 * The origin guests open `share` on, apart from the playground's, so a host's
 * app cannot reach a guest's own apps. A `*` in `VITE_SHARE_ORIGIN` stands for
 * the share's id, so one share's app cannot reach another share's storage.
 */
export function shareOrigin(share: string): string | undefined {
  const env: string | undefined = import.meta.env.VITE_SHARE_ORIGIN?.replace("*", share);
  return env && URL.canParse(env) ? new URL(env).origin : undefined;
}

export async function iceServers(share: string): Promise<RTCIceServer[]> {
  const response = await fetch(`${signaling}/shares/${share}/ice`);
  if (!response.ok) throw new Error(`the share's ICE servers: ${response.status}`);
  return ((await response.json()) as { iceServers: RTCIceServer[] }).iceServers;
}
