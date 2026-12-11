import {
  type Exchange,
  gathered,
  iceServers,
  receive,
  send,
  shareOrigin,
  signaling,
} from "../share/frames.ts";

type Guest = { pc: RTCPeerConnection; channel: RTCDataChannel | null; since: Date };
type Answer = {
  status: number;
  headers: [string, string][];
  body: ArrayBuffer | Uint8Array | string | null;
};

const base = import.meta.env.BASE_URL;
const ANSWER_TIMEOUT = 30_000;
const HTML = [["content-type", "text/html; charset=utf-8"]] as [string, string][];

/** The host half of **Share app** (RFC 0270): answers guests and serves their requests from the runtime. */
export function shareApp(tab: string, runtime: () => Window | null | undefined): void {
  const button = document.getElementById("share-app") as HTMLButtonElement;
  const dialog = document.getElementById("share-dialog") as HTMLDialogElement;
  const link = document.getElementById("share-link") as HTMLInputElement;
  const list = document.getElementById("share-guests")!;
  if (!signaling || !shareOrigin) return;
  button.hidden = false;

  let share: string | null = null;
  let token = "";
  let poll: ReturnType<typeof setInterval> | null = null;
  const guests = new Map<string, Guest>();
  const hostHeaders = () => ({ "x-share-host": token });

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
    if (guest.channel?.readyState === "open") guest.channel.send(JSON.stringify({ t: "end" }));
    guest.pc.close();
    render();
  };

  const end = () => {
    if (poll) clearInterval(poll);
    poll = null;
    share = null;
    link.value = "";
    for (const id of [...guests.keys()]) drop(id);
  };

  const local = (url: URL, key: string): string | null => {
    if (url.origin !== shareOrigin) return null;
    for (const root of ["preview", "rt"]) {
      const from = `${base}${root}/${key}`;
      if (url.pathname === from || url.pathname.startsWith(`${from}/`)) {
        return `${location.origin}${base}${root}/${tab}${url.pathname.slice(from.length)}${url.search}`;
      }
    }
    return null;
  };

  const allowed = (href: string) => {
    let path: string;
    try {
      const decoded = decodeURIComponent(new URL(href).pathname).replace(/\/{2,}/g, "/");
      path = new URL(decoded.replace(/[?#]/g, encodeURIComponent), "http://share").pathname;
    } catch {
      return false;
    }
    const preview = `${base}preview/${tab}`;
    if (path === preview || path.startsWith(`${preview}/`)) {
      return !/^\/trails(\/|$)/i.test(path.slice(preview.length));
    }
    return new RegExp(`^${base}rt/${tab}/\\d+/(pkg/|vfs/app/javascript/)`).test(path);
  };

  const outward = (text: string, key: string) =>
    text
      .replaceAll(`${location.origin}${base}`, `${shareOrigin}${base}`)
      .replaceAll(`${base}preview/${tab}`, `${base}preview/${key}`)
      .replaceAll(`${base}rt/${tab}/`, `${base}rt/${key}/`);

  const inward = (text: string, key: string) =>
    text
      .replaceAll(`${base}preview/${key}`, `${base}preview/${tab}`)
      .replaceAll(`${base}rt/${key}/`, `${base}rt/${tab}/`)
      .replaceAll(shareOrigin!, location.origin);

  const ask = (frame: Window, message: Record<string, unknown>) => {
    const port = new MessageChannel();
    return new Promise<Answer | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), ANSWER_TIMEOUT);
      port.port1.onmessage = (event: MessageEvent<Answer>) => {
        clearTimeout(timer);
        resolve(event.data);
      };
      frame.postMessage(message, location.origin, [port.port2]);
    });
  };

  const forward = async (guest: string, channel: RTCDataChannel, request: Exchange) => {
    if (request.t !== "req") return;
    const key = `s-${guest}`;
    const reply = (status: number, headers: [string, string][], body: Uint8Array | null) =>
      send(channel, { t: "res", id: request.id, status, headers }, body);
    const url = local(new URL(request.url), key);
    if (!url || !allowed(url)) {
      return reply(403, HTML, encode("<p>The host does not share this page.</p>"));
    }
    const frame = runtime();
    const answer = frame
      ? await ask(frame, {
          type: "host:request",
          method: request.method,
          url,
          headers: request.headers
            .filter(([name]) => name.toLowerCase() !== "cookie")
            .map(([name, value]): [string, string] =>
              /^(origin|referer)$/i.test(name) ? [name, inward(value, key)] : [name, value],
            ),
          body: request.body?.slice().buffer ?? null,
          guest,
        })
      : null;
    if (!answer)
      return reply(504, HTML, encode("<p>The app did not answer; reload in a moment.</p>"));
    const textual = answer.headers.some(
      ([name, value]) =>
        name.toLowerCase() === "content-type" &&
        /^(text\/|application\/(javascript|json))/.test(value),
    );
    const headers = answer.headers
      .filter(([name]) => !textual || name.toLowerCase() !== "content-length")
      .map(([name, value]): [string, string] =>
        name.toLowerCase() === "location" ? [name, outward(value, key)] : [name, value],
      );
    let body =
      answer.body == null
        ? null
        : typeof answer.body === "string"
          ? encode(answer.body)
          : new Uint8Array(answer.body);
    if (body && textual) body = encode(outward(new TextDecoder().decode(body), key));
    return reply(answer.status, headers, body);
  };

  const accept = async (current: string, id: string, sdp: string) => {
    const servers = await iceServers(current);
    if (share !== current) return;
    drop(id);
    const pc = new RTCPeerConnection({ iceServers: servers });
    const guest: Guest = { pc, channel: null, since: new Date() };
    guests.set(id, guest);
    pc.addEventListener("connectionstatechange", () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") drop(id);
    });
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
    try {
      await pc.setRemoteDescription(JSON.parse(sdp) as RTCSessionDescriptionInit);
      await pc.setLocalDescription(await pc.createAnswer());
      await fetch(`${signaling}/shares/${current}/answers/${id}`, {
        method: "PUT",
        headers: hostHeaders(),
        body: await gathered(pc),
      });
    } catch (e) {
      drop(id);
      throw e;
    }
  };

  const check = async () => {
    const current = share;
    if (!current) return;
    const response = await fetch(`${signaling}/shares/${current}/offers`, {
      headers: hostHeaders(),
    });
    if (response.status === 403 || response.status === 404) {
      end();
      list.textContent = "The share lapsed. Share again for a new link.";
    }
    if (response.status !== 200) return;
    const offer = (await response.json()) as { guest: string; sdp: string };
    await accept(current, offer.guest, offer.sdp);
  };

  const begin = async () => {
    const current = crypto.randomUUID();
    token = crypto.randomUUID();
    const claimed = await fetch(`${signaling}/shares/${current}`, {
      method: "PUT",
      headers: hostHeaders(),
    });
    if (!claimed.ok) throw new Error(`the signaling service refused the share: ${claimed.status}`);
    share = current;
    const url = new URL(`${base}share.html`, shareOrigin);
    url.search = new URLSearchParams({ share: current }).toString();
    link.value = url.href;
    poll = setInterval(() => {
      check().catch((e: unknown) => console.warn("share signaling:", e));
    }, 1500);
  };

  button.onclick = () => {
    render();
    dialog.showModal();
    (share ? Promise.resolve() : begin()).then(
      () => link.select(),
      (e: unknown) => {
        list.textContent = `Could not start the share: ${e instanceof Error ? e.message : String(e)}`;
      },
    );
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
