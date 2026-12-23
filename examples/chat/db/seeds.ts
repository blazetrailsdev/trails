/** @noRailsEquivalent PERMANENT */
import { File, StringIO } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";
import { ApplicationRecord } from "../app/models/application-record.ts";
import { Current } from "../app/models/current.ts";
import { FirstRun } from "../app/models/first-run.ts";
import { Membership } from "../app/models/membership.ts";
import { Message } from "../app/models/message.ts";
import type { Room } from "../app/models/room.ts";
import { Closed } from "../app/models/rooms/closed.ts";
import { Direct } from "../app/models/rooms/direct.ts";
import { Open } from "../app/models/rooms/open.ts";
import { User } from "../app/models/user.ts";
import { MENTION_CONTENT_TYPE } from "../app/models/user/mentionable.ts";

const PASSWORD = "secret123456";

const PEOPLE: [string, string, string][] = [
  ["mara", "Mara Lindqvist", "Engineering lead. Ask me about the roadmap, or about sourdough."],
  ["theo", "Theo Okafor", "Backend. Queues, databases and the occasional bookshelf."],
  ["priya", "Priya Natarajan", "Product designer. Pixels by day, paint by weekend."],
  ["jonas", "Jonas Weber", "Frontend. Fewer screens, better screens."],
  ["lucia", "Lucia Ferreira", "Support lead. If a customer asked it, I have an answer for it."],
  ["sam", "Sam Whitlock", "Product. Writes the plan, then rewrites the plan."],
  ["hana", "Hana Sato", "Data and ops. Owner of Biscuit, the office's favourite dog."],
  ["diego", "Diego Ramos", "Marketing. Bakes lemon cake on launch days."],
  ["ines", "Ines Moreau", "QA. Finds the bug before your customers do."],
  ["kofi", "Kofi Mensah", "Engineering, new on the team. Still learning where everything is."],
];

const ROOMS: [string, string, typeof Open | typeof Closed, string[] | null][] = [
  ["water", "Watercooler", Open, null],
  ["eng", "Engineering", Closed, ["mara", "theo", "jonas", "hana", "ines", "kofi", "priya", "bot"]],
  ["design", "Design Review", Closed, ["priya", "jonas", "sam", "lucia"]],
  [
    "launch",
    "Tidepool 2.0 Launch",
    Closed,
    ["mara", "theo", "priya", "jonas", "lucia", "sam", "hana", "diego", "ines", "kofi", "bot"],
  ],
  [
    "support",
    "Support",
    Closed,
    ["mara", "lucia", "sam", "ines", "theo", "priya", "diego", "jonas"],
  ],
];

const LINKS: Record<string, { href: string; title: string; description: string }> = {
  handbook: {
    href: "https://handbook.lanternworks.example/onboarding",
    title: "Onboarding — Lanternworks Handbook",
    description: "Your first two weeks: accounts, the codebase tour, who to ask about what.",
  },
  waitlist: {
    href: "https://docs.lanternworks.example/tidepool/waitlist-spec",
    title: "Tidepool 2.0: Waitlist spec",
    description:
      "How a guest joins the waitlist, how a host offers a table, and what happens on a no-show.",
  },
  postmortem: {
    href: "https://docs.lanternworks.example/incidents/2026-reminder-queue",
    title: "Incident review: reminder queue backlog",
    description:
      "Reminders were delayed for 40 minutes on Tuesday. Timeline, cause and follow-ups.",
  },
  release: {
    href: "https://tidepool.example/changelog/2-0",
    title: "Tidepool 2.0 is here",
    description: "Waitlists, a new booking page and reminders that guests actually read.",
  },
  recipe: {
    href: "https://recipes.cookbook.example/lemon-olive-oil-cake",
    title: "Lemon olive oil cake",
    description: "One bowl, no mixer, forty minutes. Better on day two.",
  },
};

const UNREAD_FOR_MARA = ["launch", "water", "mara/kofi"];

const DAY_ENDS_AT = 16 * 60 + 45;

async function seedFile(path: string): Promise<Uint8Array> {
  return await File.binreadAsync(String(Trails.root()!.join("db/seeds", path)));
}

function minutesAgo(day: number, minuteOfDay: number): number {
  return Math.max(0, (day + 2 * Math.floor(day / 5)) * 24 * 60 + DAY_ENDS_AT - minuteOfDay);
}

function bodyFor(text: string, users: Map<string, User>, link: string | undefined): string {
  let body = text.replace(/@(\w+)/g, (mention, key: string) => {
    const user = users.get(key);
    return user
      ? `<action-text-attachment sgid="${user.attachableSgid()}" content-type="${MENTION_CONTENT_TYPE}"></action-text-attachment>`
      : mention;
  });
  if (link != null) {
    const { href, title, description } = LINKS[link];
    body = body.replace("{link}", `<a href="${href}">${href}</a>`);
    body += `<action-text-attachment content-type="application/vnd.actiontext.opengraph-embed" href="${href}" filename="${title}" caption="${description}"></action-text-attachment>`;
  }
  return body;
}

if (!["production", "performance", "test"].includes(String(Trails.env)))
  await ApplicationRecord.logger!.silence(undefined, async () => {
    if (await User.isExists()) throw new Error("the database is already seeded");

    const now = Date.now();
    const users = new Map<string, User>();

    const [mara, ...team] = PEOPLE;
    users.set(
      mara[0],
      await FirstRun.createBang({
        name: mara[1],
        bio: mara[2],
        email_address: `${mara[0]}@example.com`,
        password: PASSWORD,
      }),
    );
    for (const [key, name, bio] of team) {
      users.set(
        key,
        await User.createBang({
          name,
          bio,
          email_address: `${key}@example.com`,
          password_digest: users.get("mara")!.password_digest,
        }),
      );
    }
    for (const [key] of PEOPLE) {
      await users.get(key)!.avatar.attach({
        io: new StringIO(await seedFile(`avatars/${key}.png`)),
        filename: `${key}.png`,
        content_type: "image/png",
      });
    }
    users.set("bot", await User.createBotBang({ name: "Deploy Bot", bio: "Posts every deploy." }));

    const rooms = new Map<string, Room>();
    rooms.set("all", (await Open.original())!);
    for (const [key, name, klass, members] of ROOMS) {
      const creator = users.get(members?.[0] ?? "mara")!;
      rooms.set(
        key,
        klass === Open
          ? await (await Open.createBang({ name, creator })).reload()
          : await klass.createFor({ name, creator }, { users: members!.map((m) => users.get(m)!) }),
      );
    }
    const script = new TextDecoder().decode(await seedFile("conversations.txt"));
    const lines = script
      .trim()
      .split(/\n\n+/)
      .flatMap((scene) => {
        const [heading, ...sceneLines] = scene.split("\n");
        const [, room, day, at] = heading.split(" ");
        const [hours, minutes] = at.split(":").map(Number);
        let minuteOfDay = hours * 60 + minutes;
        return sceneLines.map((line, index) => {
          const [, author, text, tags] = line.match(/^(\w+): ?(.*?)((?: \[\w+ [^\]]+\])*)$/)!;
          const ago = minutesAgo(Number(day), minuteOfDay);
          minuteOfDay += 1 + ((index * 7 + text.length) % 4);
          return { room, author, text, tags, ago };
        });
      })
      .sort((a, b) => b.ago - a.ago);
    for (const { room, author, text, tags, ago } of lines) {
      if (!rooms.has(room)) {
        const members = room.split("/").map((m) => users.get(m)!);
        rooms.set(
          room,
          await Current.set({ user: members[0] }, () => Direct.findOrCreateFor(members)),
        );
      }
      const extras: Record<string, string> = Object.fromEntries(
        [...tags.matchAll(/\[(\w+) ([^\]]+)\]/g)].map(([, name, value]) => [name, value]),
      );
      const createdAt = new Date(now - ago * 60_000);
      const attributes: Record<string, unknown> = {
        room: rooms.get(room)!,
        creator: users.get(author)!,
        body: bodyFor(text, users, extras.link),
        created_at: createdAt,
        updated_at: createdAt,
      };
      if (extras.image != null) {
        attributes.attachment = {
          io: new StringIO(await seedFile(`attachments/${extras.image}`)),
          filename: extras.image,
          content_type: extras.image.endsWith(".png") ? "image/png" : "image/jpeg",
        };
      }
      const message = await Message.createWithAttachmentBang(attributes);
      for (const [offset, boost] of (extras.boosts?.split(",") ?? []).entries()) {
        const [booster, content] = boost.split(":");
        const boostedAt = new Date(createdAt.getTime() + (offset + 1) * 60_000);
        await message.boosts.createBang({
          booster: users.get(booster)!,
          content,
          created_at: boostedAt,
          updated_at: boostedAt,
        });
      }
    }

    const unreadRoomIds = UNREAD_FOR_MARA.map((key) => rooms.get(key)!.id);
    await Membership.where()
      .not({ user_id: users.get("mara")!.id })
      .updateAll({ unread_at: null });
    for (const membership of await Membership.where({ user_id: users.get("mara")!.id })
      .where()
      .not({ room_id: unreadRoomIds })
      .toArray()) {
      await membership.read();
    }
  });
