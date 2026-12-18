import { ApplicationRecord } from "../../app/models/application-record.ts";
import { User } from "../../app/models/user.ts";

export const USERS = 10000;
export const ROOMS = 201;
export const ALL_HANDS_MESSAGES = 10000;
export const ROOM_MESSAGES = 100;
export const BOOST_EVERY = 7;
export const SEED = 0x5eed;
export const EPOCH = Date.UTC(2026, 0, 1);

const PASSWORD_DIGEST = "$2a$04$abcdefghijklmnopqrstuughE8Ev8uGFaUgY2cNEySvxngrb/Jzdm";
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/90.0.4430.212 Safari/537.36";
const BOOSTS = ["👍", "🎉", "❤️", "😂", "🔥", "👀"];
const WORDS = (
  "deploy release review merge branch schedule meeting lunch coffee invoice budget " +
  "design sketch prototype launch customer support ticket outage database cache queue " +
  "worker socket browser mobile desktop server latency memory profile benchmark report " +
  "draft agenda roadmap quarter planning hiring onboarding retro standup demo feedback " +
  "bug fix patch hotfix rollback migration index search query page cookie session token " +
  "avatar sidebar composer message room boost mention bot webhook account invite"
).split(" ");

let state = SEED;
function random(): number {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function pick<T>(list: readonly T[]): T {
  return list[Math.floor(random() * list.length)];
}

function at(minutes: number): string {
  return new Date(EPOCH + minutes * 60000).toISOString().replace("T", " ").replace("Z", "");
}

function membersOf(index: number): number[] {
  const ids: number[] = [];
  for (let id = 1; id <= USERS; id++) if (index % id === 0) ids.push(id);
  return ids;
}

async function insert(table: string, columns: string[], rows: unknown[][]): Promise<void> {
  const connection = await ApplicationRecord.leaseConnection();
  for (let i = 0; i < rows.length; i += 500) {
    const values = rows
      .slice(i, i + 500)
      .map((row) => `(${row.map((value) => connection.quote(value)).join(", ")})`)
      .join(",\n");
    await connection.execute(`INSERT INTO ${table} (${columns.join(", ")}) VALUES ${values}`);
  }
}

if (await User.isExists()) throw new Error("the performance database is already seeded");

await ApplicationRecord.transaction(async () => {
  const t0 = at(0);
  await insert(
    "accounts",
    ["id", "name", "join_code", "created_at", "updated_at"],
    [[1, "Chat", "bench-join-code", t0, t0]],
  );

  const users: unknown[][] = [];
  const sessions: unknown[][] = [];
  for (let id = 1; id <= USERS; id++) {
    users.push([
      id,
      `User ${id}`,
      id === 1 ? 1 : 0,
      `user${id}@example.com`,
      PASSWORD_DIGEST,
      t0,
      t0,
    ]);
    const token = "a".repeat(19) + String(id).padStart(5, "0");
    sessions.push([id, id, USER_AGENT, "127.0.0.1", t0, token, t0, t0]);
  }
  await insert(
    "users",
    ["id", "name", "role", "email_address", "password_digest", "created_at", "updated_at"],
    users,
  );
  await insert(
    "sessions",
    [
      "id",
      "user_id",
      "user_agent",
      "ip_address",
      "last_active_at",
      "token",
      "created_at",
      "updated_at",
    ],
    sessions,
  );

  const rooms: unknown[][] = [];
  const memberships: unknown[][] = [];
  const members: number[][] = [];
  for (let index = 0; index < ROOMS; index++) {
    rooms.push([index + 1, `Room ${index}`, 1, "Rooms::Closed", t0, t0]);
    members.push(membersOf(index));
    for (const userId of members[index]) memberships.push([index + 1, userId, t0, t0]);
  }
  await insert("rooms", ["id", "name", "creator_id", "type", "created_at", "updated_at"], rooms);
  await insert("memberships", ["room_id", "user_id", "created_at", "updated_at"], memberships);

  const messages: unknown[][] = [];
  const richTexts: unknown[][] = [];
  const index: unknown[][] = [];
  const boosts: unknown[][] = [];
  let id = 0;
  for (let room = 0; room < ROOMS; room++) {
    const count = room === 0 ? ALL_HANDS_MESSAGES : ROOM_MESSAGES;
    for (let n = 0; n < count; n++) {
      id++;
      const time = at(id);
      const words = Array.from({ length: 4 + Math.floor(random() * 20) }, () => pick(WORDS));
      const text = words.join(" ");
      messages.push([id, room + 1, pick(members[room]), `bench-${id}`, time, time]);
      richTexts.push([id, "body", `<div>${text}</div>`, "Message", id, time, time]);
      index.push([id, text]);
      if (id % BOOST_EVERY === 0) {
        boosts.push([id, pick(members[room]), pick(BOOSTS), time, time]);
      }
    }
  }
  await insert(
    "messages",
    ["id", "room_id", "creator_id", "client_message_id", "created_at", "updated_at"],
    messages,
  );
  await insert(
    "action_text_rich_texts",
    ["id", "name", "body", "record_type", "record_id", "created_at", "updated_at"],
    richTexts,
  );
  await insert("message_search_index", ["rowid", "body"], index);
  await insert(
    "boosts",
    ["message_id", "booster_id", "content", "created_at", "updated_at"],
    boosts,
  );
});
