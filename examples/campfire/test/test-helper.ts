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

/** Campfire's `fixtures :all`, loaded onto a blank database. */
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

/** Campfire's `file_fixture(name)`, read as bytes. */
export function fileFixture(name: string): Buffer {
  return readFileSync(fileURLToPath(new URL(`fixtures/files/${name}`, import.meta.url)));
}
