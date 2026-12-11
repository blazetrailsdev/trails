import { type Exchange, gathered, iceServers, receive, send, signaling } from "../share/frames.ts";

type Guest = { pc: RTCPeerConnection; channel: RTCDataChannel | null; since: Date };

const base = import.meta.env.BASE_URL;

/**
 * The host half of **Share app** (RFC 0270): it answers each guest's offer,
 * and hands each request that arrives over a guest's data channel to the
 * runtime, as the service worker hands the preview's own.
 */
export function shareApp(tab: string, runtime: () => Window | null | undefined): void {
  const button = document.getElementById("share-app") as HTMLButtonElement;
  const dialog = document.getElementById("share-dialog") as HTMLDialogElement;
  const link = document.getElementById("share-link") as HTMLInputElement;
  const list = document.getElementById("share-guests")!;
  if (!signaling) return;
  button.hidden = false;

  let share: string | null = null;
  let poll: ReturnType<typeof setInterval> | null = null;
  let ice: Promise<RTCIceServer[]> | null = null;
  const guests = new Map<string, Guest>();

  const render = () => {
    const open = [...guests].filter(([, g]) => g.channel?.readyState === "open");
    list.textContent = open.length
      ? `Connected: ${open.map(([id, g]) => `guest ${id.slice(0, 8)} (since ${g.since.toLocaleTimeString()})`).join(", ")}`
      : "No one is connected.";
    button.textContent = open.length ? `Sharing (${open.length})` : "Share app";
  };

  const drop = (id: string) => {
    const guest = guests.get(id);
    if (!guest) return;
    guests.delete(id);
    guest.pc.close();
    render();
  };

  const end = () => {
    if (poll) clearInterval(poll);
    poll = null;
    share = null;
    ice = null;
    for (const [id, guest] of guests) {
      if (guest.channel?.readyState === "open") guest.channel.send(JSON.stringify({ t: "end" }));
      drop(id);
    }
  };

  const allowed = (url: URL) => {
    if (url.origin !== location.origin) return false;
    if (url.pathname.startsWith(`${base}rt/${tab}/`)) return true;
    const root = `${base}preview/${tab}`;
    if (url.pathname !== root && !url.pathname.startsWith(`${root}/`)) return false;
    const path = url.pathname.slice(root.length);
    return !/^\/trails(\/|$)/.test(path);
  };

  const forward = async (guest: string, channel: RTCDataChannel, request: Exchange) => {
    if (request.t !== "req") return;
    const url = new URL(request.url);
    const reply = (status: number, headers: [string, string][], body: Uint8Array | null) =>
      send(channel, { t: "res", id: request.id, status, headers }, body);
    if (!allowed(url)) {
      const text = "<p style='font-family:system-ui'>The host does not share this page.</p>";
      return reply(403, [["content-type", "text/html; charset=utf-8"]], encode(text));
    }
    const frame = runtime();
    if (!frame) {
      const text =
        "<p style='font-family:system-ui'>The app is restarting; reload in a moment.</p>";
      return reply(503, [["content-type", "text/html; charset=utf-8"]], encode(text));
    }
    const port = new MessageChannel();
    const answer = new Promise<{
      status: number;
      headers: [string, string][];
      body: ArrayBuffer | Uint8Array | string | null;
    }>((resolve) => (port.port1.onmessage = (event) => resolve(event.data)));
    frame.postMessage(
      {
        type: "host:request",
        method: request.method,
        url: request.url,
        headers: request.headers.filter(([name]) => name.toLowerCase() !== "cookie"),
        body: request.body?.slice().buffer ?? null,
        guest,
      },
      location.origin,
      [port.port2],
    );
    const { status, headers, body } = await answer;
    return reply(
      status,
      headers,
      body == null ? null : typeof body === "string" ? encode(body) : new Uint8Array(body),
    );
  };

  const accept = async (id: string, sdp: string) => {
    const pc = new RTCPeerConnection({ iceServers: await ice! });
    const guest: Guest = { pc, channel: null, since: new Date() };
    guests.set(id, guest);
    pc.addEventListener("datachannel", ({ channel }) => {
      guest.channel = channel;
      receive(
        channel,
        (request) => {
          forward(id, channel, request).catch(() => drop(id));
        },
        () => drop(id),
      );
      channel.addEventListener("open", render);
      channel.addEventListener("close", () => drop(id));
      render();
    });
    await pc.setRemoteDescription(JSON.parse(sdp) as RTCSessionDescriptionInit);
    await pc.setLocalDescription(await pc.createAnswer());
    await fetch(`${signaling}/shares/${share}/answers/${id}`, {
      method: "PUT",
      body: await gathered(pc),
    });
  };

  const check = async () => {
    const response = await fetch(`${signaling}/shares/${share}/offers`);
    if (response.status !== 200) return;
    const offer = (await response.json()) as { guest: string; sdp: string };
    await accept(offer.guest, offer.sdp);
  };

  const begin = () => {
    share = crypto.randomUUID();
    ice = iceServers(share);
    const url = new URL(`${base}share.html`, location.href);
    url.search = new URLSearchParams({ share, tab }).toString();
    link.value = url.href;
    poll = setInterval(() => {
      check().catch((e: unknown) => console.warn("share signaling:", e));
    }, 1500);
  };

  button.onclick = () => {
    if (!share) begin();
    render();
    dialog.showModal();
    link.select();
  };
  dialog.addEventListener("close", () => {
    if (dialog.returnValue === "end") end();
    render();
  });
  addEventListener("pagehide", end);
}

function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
