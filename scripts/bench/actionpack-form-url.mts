import { resolve } from "node:path";
import { argv } from "node:process";

const WARMUP_MS = 400;
const SLICES = 400;
const SLICE_NS = 2e6;

type Fn = () => unknown;
let sink: unknown;

interface Mapper {
  resources(name: string, block?: (this: Mapper) => void): void;
}

type RouteHelpers = Record<
  "roomPath" | "roomMessagePath" | "roomMessagesPath" | "roomMessageUrl",
  (...args: unknown[]) => string
>;

async function load(checkout: string): Promise<[name: string, fn: Fn][]> {
  const dist = (path: string) => import(resolve(checkout, "packages", path));
  await dist("actionpack/dist/index.js");
  const { RouteSet } = await dist("actionpack/dist/action-dispatch/routing/route-set.js");
  const csrf = await dist("actionpack/dist/action-controller/metal/request-forgery-protection.js");
  const { include } = await dist("ruby-compat/dist/include.js");
  const { Base64 } = await dist("ruby-compat/dist/base64.js");
  const { OpenSSL } = await dist("ruby-compat/dist/openssl.js");

  const routes = new RouteSet();
  routes.draw(function (this: Mapper) {
    this.resources("rooms", function (this: Mapper) {
      this.resources("messages");
    });
  });
  const defaults = { host: "chat.example.com", protocol: "https://" };
  const urlOptions = Object.freeze({
    ...defaults,
    port: null,
    _recall: { controller: "rooms", action: "show", id: "1" },
    scriptName: "",
  });
  class Host {
    urlOptions(): unknown {
      return urlOptions;
    }
  }
  include(Host, routes.urlHelpers());
  (Host as unknown as { defaultUrlOptions: unknown }).defaultUrlOptions = defaults;
  const t = new Host() as unknown as RouteHelpers;
  class Param {
    constructor(readonly id: string) {}
    toParam(): string {
      return this.id;
    }
  }
  const room = new Param("12");
  const message = new Param("3456");

  const token = Base64.urlsafeEncode64(OpenSSL.Digest.SHA256.digest("chat"), { padding: false });
  const key = OpenSSL.Digest.SHA256.digest("key");
  const masked = Buffer.concat([key, key]);
  const controller = {
    ...csrf,
    perFormCsrfTokens: true,
    request: { env: { "action_controller.csrf_token": token }, path: "/rooms/12" },
  };
  const formOptions = { action: "/rooms/12/messages/3456/boosts", method: "post" };

  return [
    ["roomPath(room)", () => t.roomPath(room)],
    ["roomMessagePath(room, message)", () => t.roomMessagePath(room, message)],
    ["roomMessagesPath(room, { before })", () => t.roomMessagesPath(room, { before: 7 })],
    ["roomMessageUrl(room, message)", () => t.roomMessageUrl(room, message)],
    ["encodeCsrfToken", () => csrf.encodeCsrfToken(masked)],
    ["decodeCsrfToken", () => csrf.decodeCsrfToken(token)],
    [
      "HMAC.digest",
      () => OpenSSL.HMAC.digest(OpenSSL.Digest.SHA256.new(), key, "/rooms/12/messages#post"),
    ],
    ["normalizeActionPath", () => csrf.normalizeActionPath.call(controller, formOptions.action)],
    ["maskToken", () => csrf.maskToken.call(controller, key)],
    [
      "maskedAuthenticityToken (await)",
      () => csrf.maskedAuthenticityToken.call(controller, { formOptions }),
    ],
  ];
}

async function time(fn: Fn, calls: number): Promise<number> {
  const isAsync = fn() instanceof Promise;
  const t = performance.now();
  if (isAsync) for (let i = 0; i < calls; i++) sink = await fn();
  else for (let i = 0; i < calls; i++) sink = fn();
  return ((performance.now() - t) * 1e6) / calls;
}

function quantile(values: number[], q: number): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length * q)];
}

const checkouts = argv.length > 2 ? [argv[2], "."] : ["."];
const builds: [name: string, fn: Fn][][] = [];
for (const checkout of checkouts) builds.push(await load(checkout));

console.log("p10 ns per call, one column per checkout, then median old/new");
for (const [i, [name]] of builds[0].entries()) {
  const fns = builds.map((cases) => cases[i][1]);
  const start = performance.now();
  while (performance.now() - start < WARMUP_MS) for (const fn of fns) await time(fn, 100);
  const calls = Math.max(5, Math.round(SLICE_NS / (await time(fns[0], 200))));
  const slices: number[][] = fns.map(() => []);
  for (let slice = 0; slice < SLICES; slice++) {
    for (let k = 0; k < fns.length; k++) {
      const side = (slice + k) % fns.length;
      slices[side].push(await time(fns[side], calls));
    }
  }
  const cells = slices.map((side) => quantile(side, 0.1).toFixed(0).padStart(8));
  const ratios = slices[0].map((old, slice) => old / slices[slices.length - 1][slice]);
  const ratio = fns.length === 2 ? `${quantile(ratios, 0.5).toFixed(2)}x` : "";
  console.log(`${name.padEnd(40)}${cells.join("")}${ratio.padStart(9)}`);
}
if (sink === Symbol()) console.log(sink);
