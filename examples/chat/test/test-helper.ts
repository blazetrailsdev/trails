import { env, setEnv } from "@blazetrails/ruby-compat";

if (env.TRAILS_ENV == null) setEnv("TRAILS_ENV", "test");
await import("../config/environment.ts");
await import("@blazetrails/trailties/test-help");

const { Base } = await import("@blazetrails/activerecord");
const pool = Base.connectionPool();
await pool.schemaReflection.loadAllBang(pool);

const { FixtureSet } = await import("@blazetrails/activerecord/fixtures.js");
const { fileURLToPath } = await import("node:url");
const { readFileSync } = await import("node:fs");

const { Account } = await import("../app/models/account.ts");
const { Boost } = await import("../app/models/boost.ts");
const { Membership } = await import("../app/models/membership.ts");
const { Message } = await import("../app/models/message.ts");
const { Room } = await import("../app/models/room.ts");
const { Search } = await import("../app/models/search.ts");
const { Session } = await import("../app/models/session.ts");
const { User } = await import("../app/models/user.ts");
const { Webhook } = await import("../app/models/webhook.ts");
const { Subscription } = await import("../app/models/push/subscription.ts");

const FIXTURES = fileURLToPath(new URL("fixtures", import.meta.url));
const FIXTURE_SETS = [
  "accounts",
  "users",
  "rooms",
  "memberships",
  "messages",
  "boosts",
  "searches",
  "sessions",
  "webhooks",
  "push/subscriptions",
  "action_text/rich_texts",
];

const TABLES = [
  "active_storage_variant_records",
  "active_storage_attachments",
  "active_storage_blobs",
  "action_text_rich_texts",
  "push_subscriptions",
  "webhooks",
  "sessions",
  "searches",
  "boosts",
  "messages",
  "memberships",
  "bans",
  "rooms",
  "users",
  "accounts",
];

/** Empties the app's tables, children first, so each test starts from a blank database. */
export async function resetDatabase(): Promise<void> {
  const connection = await Base.leaseConnection();
  for (const table of TABLES) await connection.execute(`delete from ${table}`);
}

/** Chat's `fixtures :all`, loaded onto a blank database. */
export async function loadFixtures(): Promise<void> {
  cachedFixtures.clear();
  await resetDatabase();
  FixtureSet.resetCache();
  await FixtureSet.createFixtures(FIXTURES, FIXTURE_SETS);
}

const FIXTURE_CLASSES = {
  accounts: Account,
  users: User,
  rooms: Room,
  memberships: Membership,
  messages: Message,
  boosts: Boost,
  searches: Search,
  sessions: Session,
  webhooks: Webhook,
  push_subscriptions: Subscription,
};

const cachedFixtures = new Map<string, unknown>();

/** The record a fixture label names, as Rails' `users(:david)` reads it: one instance per test. */
export async function fixture<T>(set: keyof typeof FIXTURE_CLASSES, label: string): Promise<T> {
  const key = `${set}:${label}`;
  if (!cachedFixtures.has(key)) {
    cachedFixtures.set(
      key,
      await (FIXTURE_CLASSES[set] as unknown as typeof Base).find(FixtureSet.identify(label)),
    );
  }
  return cachedFixtures.get(key) as T;
}

/** Chat's `file_fixture(name)`, read as bytes. */
export function fileFixture(name: string): Buffer {
  return readFileSync(fileURLToPath(new URL(`fixtures/files/${name}`, import.meta.url)));
}

const { beforeEach, afterEach } = await import("vitest");
const { TestCase: ActiveJobTestCase } = await import("@blazetrails/activejob/test-case");
const { TestHelper: ActionCableTestHelper } = await import("@blazetrails/actioncable/test-helper");
const { ActionCable } = await import("@blazetrails/actioncable");
const { include } = await import("@blazetrails/ruby-compat");
const { Pool } = await import("../lib/web-push/pool.ts");

/** Chat's `ActiveSupport::TestCase`, which includes `ActiveJob::TestHelper`. */
export class ChatTestCase extends ActiveJobTestCase {
  static {
    (this as unknown as { useTransactionalTests: boolean }).useTransactionalTests = false;
    (this as unknown as { fixturePaths: string[] }).fixturePaths = [FIXTURES];
    (this as unknown as { fixtures(...names: string[]): void }).fixtures(":all");
  }

  test(): void {}
}

/** A Chat test case that also includes `ActionCable::TestHelper`. */
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class ChatCableTestCase extends ChatTestCase {
  override async beforeSetup(): Promise<unknown> {
    await super.beforeSetup();
    return await ActionCableTestHelper.prototype.beforeSetup.call(this);
  }

  override async afterTeardown(): Promise<void> {
    await ActionCableTestHelper.prototype.afterTeardown.call(this);
    await super.afterTeardown();
  }
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
export interface ChatCableTestCase extends InstanceType<typeof ActionCableTestHelper> {}
include(ChatCableTestCase, ActionCableTestHelper);

const { Behavior: ChannelTestBehavior } =
  await import("@blazetrails/actioncable/channel/test-case");

/** Chat's `ActionCable::Channel::TestCase`, with the app's fixtures. */
export class ChatChannelTestCase extends ChatCableTestCase {}
include(ChatChannelTestCase, ChannelTestBehavior);

const { Behavior: ConnectionTestBehavior } =
  await import("@blazetrails/actioncable/connection/test-case");

/** Chat's `ActionCable::Connection::TestCase`, with the app's fixtures. */
export class ChatConnectionTestCase extends ChatTestCase {}
include(ChatConnectionTestCase, ConnectionTestBehavior);

const { TestCase: ActionViewTestCase, TestController: ActionViewTestController } =
  await import("@blazetrails/actionview/test-case");
const { ActionController } = await import("@blazetrails/actionpack");
await ActionController.Trailties.Helpers.inherited(ActionViewTestController as never);

/** Chat's `ActionView::TestCase`, with the app's fixtures. */
export class ChatViewTestCase extends ActionViewTestCase {
  static {
    (this as unknown as { useTransactionalTests: boolean }).useTransactionalTests = false;
    (this as unknown as { fixturePaths: string[] }).fixturePaths = [FIXTURES];
    (this as unknown as { fixtures(...names: string[]): void }).fixtures(":all");
  }

  test(): void {}
}

/** Runs Chat's test setup and teardown around each test of the enclosing `describe`. */
type Hooks = { beforeSetup(): unknown; afterTeardown(): unknown };
export function useTestCase(): () => ChatTestCase;
export function useTestCase<T extends Hooks>(klass: new (name: string) => T): () => T;
export function useTestCase<T extends Hooks>(
  klass: new (name: string) => T = ChatTestCase as never,
): () => T {
  let current: T;
  beforeEach(async () => {
    cachedFixtures.clear();
    current = new klass("test");
    await current.beforeSetup();
    ((ActionCable.server() as { pubsub: unknown }).pubsub as { clear(): void }).clear();
    const x = TrailsApp.application.config.x as unknown as {
      webPushPool: InstanceType<typeof Pool>;
    };
    await x.webPushPool.shutdown();
    x.webPushPool = new Pool({
      invalidSubscriptionHandler: x.webPushPool.invalidSubscriptionHandler,
    });
  });
  afterEach(async () => {
    await current.afterTeardown();
  });
  return () => current;
}

const { expect, vi } = await import("vitest");
const { HTTP } = await import("@blazetrails/ruby-compat/net/http");
const { HTTPResponse } = await import("@blazetrails/ruby-compat/net/http/response");
const { URI } = await import("@blazetrails/ruby-compat/uri");

type StubbedRequest = { method: string; path: string; body: string | Uint8Array | null };
type Stub = {
  method: string;
  host: string;
  path: string;
  status: number;
  body: Uint8Array;
  chunks: Uint8Array[] | null;
  chunksRead: number;
  headers: Record<string, string>;
  with: Record<string, unknown> | null;
  served: StubbedRequest[];
};
const stubs: Stub[] = [];
const allowedHosts = new Set<string>();
const realStart = HTTP.prototype.start;
const realRequest = HTTP.prototype.request;

afterEach(() => {
  stubs.length = 0;
  allowedHosts.clear();
});

/** WebMock's `disable_net_connect!(allow: [host])`: a request to `host` makes a real connection. */
export function allowNetConnect(host: string): void {
  allowedHosts.add(host);
}

function stubbedResponse(stub: Stub): unknown {
  const code = String(stub.status);
  const response = new (HTTPResponse.responseClass(code))("1.1", code, "");
  for (const [key, value] of Object.entries(stub.headers)) response.addField(key, value);
  Object.assign(response as object, {
    async readBody(_dest: unknown = null, block: ((chunk: Uint8Array) => unknown) | null = null) {
      if (block) {
        for (const chunk of stub.chunks ?? [stub.body]) {
          stub.chunksRead += 1;
          await block(chunk);
        }
      }
      return stub.body;
    },
  });
  Object.defineProperty(response, "body", { get: () => stub.body });
  return response;
}

/**
 * WebMock's `stub_request(method, url).to_return(...)`: a `Net::HTTP#request` to `url`
 * answers the given response, and any other request raises, as `disable_net_connect!`
 * does. Answers the requests it served.
 */
export function stubRequest(
  method: string,
  url: string,
  {
    status = 200,
    body = "",
    chunks = null,
    headers = {},
    with: withBody = null,
  }: {
    status?: number;
    body?: string | Uint8Array;
    chunks?: string[] | null;
    headers?: Record<string, string>;
    with?: Record<string, unknown> | null;
  } = {},
): StubbedRequest[] & { chunksRead(): number } {
  const target = URI.parse(url) as { host: string; path: string };
  const stub: Stub = {
    method: method.toUpperCase(),
    host: target.host,
    path: target.path === "" ? "/" : target.path,
    status,
    body: typeof body === "string" ? new TextEncoder().encode(body) : body,
    chunks: chunks === null ? null : chunks.map((chunk) => new TextEncoder().encode(chunk)),
    chunksRead: 0,
    headers,
    with: withBody,
    served: [],
  };
  stubs.push(stub);
  if (!vi.isMockFunction(HTTP.prototype.request)) {
    vi.spyOn(HTTP.prototype, "start").mockImplementation(async function (
      this: InstanceType<typeof HTTP>,
      block?: (http: InstanceType<typeof HTTP>) => unknown,
    ) {
      if (allowedHosts.has(this.address)) return await realStart.call(this, block as never);
      return block ? await block(this) : this;
    });
    vi.spyOn(HTTP.prototype, "request").mockImplementation(async function (
      this: InstanceType<typeof HTTP>,
      request: StubbedRequest,
      _body?: unknown,
      block?: (response: unknown) => unknown,
    ) {
      const match = stubs.findLast(
        (s) =>
          s.method === request.method &&
          s.host === this.address &&
          s.path === request.path &&
          (s.with === null ||
            expect.objectContaining(s.with).asymmetricMatch(JSON.parse(String(request.body)))),
      );
      if (!match && allowedHosts.has(this.address)) {
        return await realRequest.call(this, request as never, _body as never, block as never);
      }
      if (!match) {
        throw new Error(
          `Real HTTP connections are disabled. Unregistered request: ${request.method} ${this.address}${request.path}`,
        );
      }
      match.served.push({ method: request.method, path: request.path, body: request.body });
      const response = stubbedResponse(match);
      if (block) await block(response);
      return response as never;
    } as never);
  }
  return Object.assign(stub.served, { chunksRead: () => stub.chunksRead });
}

const { Trails: TrailsApp } = await import("@blazetrails/trailties");

/** The application's route helpers, as `Rails.application.routes.url_helpers`. */
export function urlHelpers(): Record<string, (...args: unknown[]) => string> {
  return TrailsApp.application.routes().urlHelpers() as unknown as Record<
    string,
    (...args: unknown[]) => string
  >;
}

const { Resolv } = await import("@blazetrails/ruby-compat");

/** Chat's `DnsTestHelper::WEB_PUSH_PUBLIC_TEST_IP`. */
export const WEB_PUSH_PUBLIC_TEST_IP = "142.250.185.206";

/** Chat's `DnsTestHelper#stub_dns_resolution`: every lookup answers these addresses. */
export function stubDnsResolution(...ips: string[]): void {
  vi.spyOn(Resolv, "getaddresses").mockResolvedValue(ips.map(String));
}

/** Chat's `DnsTestHelper#stub_dns_failure`: every lookup raises. */
export function stubDnsFailure(error: new (message?: string) => Error = Resolv.ResolvError): void {
  vi.spyOn(Resolv, "getaddresses").mockRejectedValue(new error("stubbed"));
}

/** Chat's `DnsTestHelper#stub_web_push_dns_resolution`. */
export function stubWebPushDnsResolution(): void {
  stubDnsResolution(WEB_PUSH_PUBLIC_TEST_IP);
}

const { ApplicationController } = await import("../app/controllers/application-controller.ts");

/** Chat's `MentionTestHelper#mention_attachment_for`. */
export async function mentionAttachmentFor(name: string): Promise<string> {
  const user = await fixture<InstanceType<typeof User>>("users", name);
  const attachmentBody = String(
    await (ApplicationController as unknown as { render(o: object): Promise<unknown> }).render({
      partial: "users/mention",
      locals: { user },
    }),
  );
  return `<action-text-attachment sgid="${user.attachableSgid()}" content-type="application/vnd.campfire.mention" content="${attachmentBody.replaceAll('"', "&quot;")}"></action-text-attachment>`;
}

const { fixtureFileUpload: _fixtureFileUpload } = await import("@blazetrails/actionpack/testing");

/** `ActionDispatch::TestProcess#fixture_file_upload`, resolved against `test/fixtures/files`. */
export function fixtureFileUpload(name: string, mimeType?: string): unknown {
  return _fixtureFileUpload.call(
    { constructor: {} } as never,
    fileURLToPath(new URL(`fixtures/files/${name}`, import.meta.url)),
    mimeType,
  );
}

const { isPresent } = await import("@blazetrails/activesupport");
const { IntegrationTest } = await import("@blazetrails/actionpack/testing");
const { CookieJar } = await import("@blazetrails/actionpack");
const { HTML5: NokogiriHTML5 } = await import("@blazetrails/nokogiri");
const { domId } = await import("@blazetrails/actionview");
const { Tryable } = await import("@blazetrails/activesupport");
const { rbBlockGivenP } = await import("@blazetrails/ruby-compat/hash");

const { TestHelper: ActiveJobTestHelper } = await import("@blazetrails/activejob/test-helper");
const { TestHelper: TurboTestHelper } =
  await import("@blazetrails/turbo/broadcastable/test-helper");

/**
 * Chat's `ActionDispatch::IntegrationTest`, with the `ActiveJob::TestHelper`,
 * `Turbo::Broadcastable::TestHelper` and `SessionTestHelper` its `ActiveSupport::TestCase` includes.
 */
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class ChatIntegrationTest extends IntegrationTest {
  static {
    (this as unknown as { useTransactionalTests: boolean }).useTransactionalTests = false;
    (this as unknown as { fixturePaths: string[] }).fixturePaths = [FIXTURES];
    (this as unknown as { fixtures(...names: string[]): void }).fixtures(":all");
  }

  /** Chat's `SessionTestHelper#parsed_cookies`. */
  parsedCookies() {
    return CookieJar.build(this.request as never, this.cookies.toHash() as Record<string, string>);
  }

  /** Chat's `SessionTestHelper#sign_in`. */
  async signIn(user: string | InstanceType<typeof User>): Promise<void> {
    if (!(user instanceof User)) user = await fixture<InstanceType<typeof User>>("users", user);
    await this.post((this as unknown as RouteHelpers).sessionUrl(), {
      params: { email_address: user.email_address, password: "secret123456" },
    });
    expect(isPresent(this.cookies.get("session_token"))).toBe(true);
  }

  /** Chat's `TurboTestHelper#assert_rendered_turbo_stream_broadcast`. */
  assertRenderedTurboStreamBroadcast(...args: unknown[]): void {
    const block = rbBlockGivenP(args.at(-1)) ? (args.pop() as () => void) : null;
    const { action, target: targetArgs } = args.pop() as { action: string; target: unknown[] };
    const streams = this.findBroadcastsFor(...args);
    const target = domId(...(targetArgs as [unknown, string?]));
    (this as unknown as { assertSelect(...a: unknown[]): void }).assertSelect(
      NokogiriHTML5.fragment(streams),
      `turbo-stream[action="${action}"][target="${target}"]`,
      ...(block === null ? [] : [block]),
    );
  }

  /** @internal */
  private findBroadcastsFor(...streambles: unknown[]): string {
    const broadcasting = streambles
      .map((streamble) => (Tryable.try(streamble, "toGidParam") as string | null) ?? streamble)
      .join(":");

    const broadcasts = (
      (ActionCable.server() as { pubsub: unknown }).pubsub as {
        broadcasts(channel: string): string[];
      }
    ).broadcasts(broadcasting);
    return broadcasts.map((b) => JSON.parse(b) as string).join("\n\n");
  }

  test(): void {}
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface ChatIntegrationTest
  extends
    Omit<InstanceType<typeof ActiveJobTestHelper>, "beforeSetup" | "afterTeardown">,
    Omit<typeof TurboTestHelper, symbol>,
    InstanceType<typeof ActionCableTestHelper> {
  streamNameFrom(streamables: unknown): string;
}
include(ChatIntegrationTest, ActiveJobTestHelper);
include(ChatIntegrationTest, TurboTestHelper);

/** The application's named route helpers, which an integration test reaches through its session. */
export type RouteHelpers = Record<`${string}Url` | `${string}Path`, (...args: unknown[]) => string>;

/** `useTestCase(ChatIntegrationTest)`, typed with the route helpers. */
export function useIntegrationTest(): () => ChatIntegrationTest & RouteHelpers {
  return useTestCase(ChatIntegrationTest as never) as unknown as () => ChatIntegrationTest &
    RouteHelpers;
}
