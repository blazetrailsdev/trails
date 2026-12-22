import {
  type Exchange,
  type Head,
  type SocketFrame,
  gathered,
  iceServers,
  receive,
  send,
  sendSocket,
  shareOrigin,
  signaling,
} from "./frames.ts";

const SHARE = /^[0-9a-f-]{36}$/;
const query = new URLSearchParams(location.search);
const share = query.get("share") ?? "";
const stored = `trails-share:${share}`;
const fresh = !query.get("tab") || query.get("tab") !== sessionStorage.getItem(stored);
if (fresh) {
  query.set("tab", `s-${crypto.randomUUID()}`);
  sessionStorage.setItem(stored, query.get("tab")!);
  location.replace(`?${query}`);
}
const tab = query.get("tab")!;
const guest = tab.slice(2);
const base = import.meta.env.BASE_URL;
const status = document.getElementById("share-status")!;
const view = document.getElementById("share-view") as HTMLIFrameElement;

let connection: RTCPeerConnection | null = null;
let channel: RTCDataChannel | null = null;
let ended = false;
let next = 1;
const pending = new Map<number, MessagePort>();
const sockets = new Map<number, MessagePort>();

function stopped(port: MessagePort): void {
  const body = new TextEncoder().encode("<p>The host stopped sharing.</p>");
  port.postMessage({ status: 503, headers: [["content-type", "text/html"]], body });
}

function end(): void {
  if (ended) return;
  ended = true;
  channel?.close();
  connection?.close();
  for (const port of pending.values()) stopped(port);
  pending.clear();
  for (const port of sockets.values()) {
    port.onmessage = null;
    port.postMessage({ type: "close", code: 1006, reason: "The host stopped sharing." });
    port.close();
  }
  sockets.clear();
  view.hidden = true;
  view.removeAttribute("src");
  document.getElementById("share-bar")!.hidden = true;
  document.getElementById("share-ended")!.hidden = false;
}

navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
  const [port] = event.ports;
  if (event.data?.type === "sw:socket") {
    if (ended || channel?.readyState !== "open") {
      port.postMessage({ type: "close", code: 1006, reason: "The host stopped sharing." });
      return;
    }
    const id = next++;
    const open = channel;
    const lost = () => {
      sockets.delete(id);
      port.onmessage = null;
      port.postMessage({ type: "close", code: 1006, reason: "The host stopped sharing." });
      port.close();
    };
    sockets.set(id, port);
    port.onmessage = (frame: MessageEvent<SocketFrame>) => {
      if (!sockets.has(id)) return;
      if (frame.data.type === "close") sockets.delete(id);
      try {
        sendSocket(open, { t: "wsf", id, frame: frame.data });
      } catch {
        lost();
      }
    };
    try {
      sendSocket(open, { t: "ws", id, url: event.data.url, protocols: event.data.protocols });
    } catch {
      lost();
    }
    return;
  }
  if (event.data?.type !== "sw:request") return;
  if (ended || channel?.readyState !== "open") return stopped(port);
  const { method, url, headers, body } = event.data as Extract<Head, { t: "req" }> & {
    body: ArrayBuffer | null;
  };
  const id = next++;
  pending.set(id, port);
  send(channel, { t: "req", id, method, url, headers }, body ? new Uint8Array(body) : null).catch(
    () => end(),
  );
});
navigator.serviceWorker.startMessages();

function answered(exchange: Exchange): void {
  if (exchange.t === "wsf") {
    const port = sockets.get(exchange.id);
    port?.postMessage(exchange.frame);
    if (port && exchange.frame.type === "close") {
      sockets.delete(exchange.id);
      port.onmessage = null;
      port.close();
    }
    return;
  }
  if (exchange.t !== "res") return;
  const port = pending.get(exchange.id);
  pending.delete(exchange.id);
  port?.postMessage({ status: exchange.status, headers: exchange.headers, body: exchange.body });
}

async function serviceWorker(): Promise<void> {
  await navigator.serviceWorker.register(`${base}sw.js`, { scope: base });
  const registration = await navigator.serviceWorker.ready;
  if (navigator.serviceWorker.controller) return;
  const claimed = new Promise((resolve) =>
    navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }),
  );
  registration.active?.postMessage({ type: "sw:claim" });
  await claimed;
}

async function connect(): Promise<void> {
  if (!signaling || !SHARE.test(share)) throw new Error("this share link is incomplete");
  if (shareOrigin(share) !== location.origin) {
    throw new Error("this link opens a share on another share's origin");
  }
  await serviceWorker();
  const pc = new RTCPeerConnection({ iceServers: await iceServers(share) });
  connection = pc;
  channel = pc.createDataChannel("app");
  receive(channel, answered, end);
  channel.addEventListener("close", end);
  let lost: ReturnType<typeof setTimeout> | null = null;
  pc.addEventListener("connectionstatechange", () => {
    if (lost) clearTimeout(lost);
    lost = null;
    if (pc.connectionState === "failed" || pc.connectionState === "closed") end();
    else if (pc.connectionState === "disconnected") lost = setTimeout(end, 4000);
  });
  await pc.setLocalDescription(await pc.createOffer());
  await fetch(`${signaling}/shares/${share}/offers/${guest}`, {
    method: "PUT",
    body: await gathered(pc),
  });
  status.textContent = "waiting for the host…";
  for (let tries = 0; !pc.remoteDescription && tries < 120; tries++) {
    const response = await fetch(`${signaling}/shares/${share}/answers/${guest}`);
    if (response.status !== 200) await new Promise((resolve) => setTimeout(resolve, 1000));
    else
      await pc.setRemoteDescription(JSON.parse(((await response.json()) as { sdp: string }).sdp));
  }
  if (!pc.remoteDescription) throw new Error("the host did not answer; is its tab still open?");
  if (channel.readyState !== "open") {
    await new Promise((resolve) => channel!.addEventListener("open", resolve, { once: true }));
  }
  status.textContent = "connected. Changes show on your next request.";
  view.src = `${base}preview/${tab}${query.get("path") ?? "/"}`;
  view.hidden = false;
}

if (!fresh)
  connect().catch((e: unknown) => {
    status.textContent = `could not connect: ${e instanceof Error ? e.message : String(e)}`;
  });
