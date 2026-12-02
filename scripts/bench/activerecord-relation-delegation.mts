import { Base, type Relation } from "@blazetrails/activerecord";

const WARMUP = 20_000;
const RUNS = 5;
const CALLS = 200_000;
const SLOW_CALLS = 10_000;

let delegated = 0;

function define(klass: typeof Base): void {
  klass.tableName = "posts";
  klass.scope("newestFirst", function (this: Relation<Base>) {
    return this.order({ created_at: "desc", id: "desc" });
  });
  klass.scope("withDetails", function (this: Relation<Base>) {
    return this.joins("INNER JOIN users ON users.id = posts.user_id").select("posts.id");
  });
}

class Post extends Base {
  static answer(): number {
    return 42;
  }
  static {
    define(this);
  }
}

class MissPost extends Base {
  static answer(): number {
    return 42;
  }
  static override generateRelationMethod(): void {
    delegated++;
  }
  static {
    define(this);
  }
}

type Delegating = Relation<Base> & {
  answer(): number;
  newestFirst(): Delegating;
  limit(n: number): Delegating;
};
type Scoped = { withDetails(): Delegating };

let sink: unknown;

function time(fn: () => unknown, calls: number): number {
  const t = performance.now();
  for (let i = 0; i < calls; i++) sink = fn();
  return ((performance.now() - t) * 1e6) / calls;
}

function best(fn: () => unknown, calls = CALLS): number {
  time(fn, Math.min(WARMUP, calls));
  let ns = Infinity;
  for (let run = 0; run < RUNS; run++) ns = Math.min(ns, time(fn, calls));
  return ns;
}

function row(name: string, ns: number): void {
  console.log(`${name.padEnd(58)}${ns.toFixed(ns < 100 ? 1 : 0).padStart(10)}`);
}

async function main(): Promise<void> {
  await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
  const conn = await Base.leaseConnection();
  await conn.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL)");
  await conn.execute(
    "CREATE TABLE posts (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, body TEXT, created_at TEXT)",
  );
  await Post.loadSchema();
  await MissPost.loadSchema();

  const generated = Post.where({ user_id: 1 }) as unknown as Delegating;
  const miss = MissPost.where({ user_id: 1 }) as unknown as Delegating;
  if (Object.getOwnPropertyNames(Post.generatedRelationMethods()).includes("answer")) {
    throw new Error("answer is generated before its first call");
  }
  generated.answer();
  miss.answer();

  console.log(`node ${globalThis.process?.versions.node}; best of ${RUNS} runs, ns per call`);
  const floor = best(() => generated.scoping(() => Post.answer()));
  row("rel.scoping(() => Post.answer()), no delegation", floor);
  const answerGenerated = best(() => generated.answer());
  row("rel.answer(), generated method", answerGenerated);
  const answerMiss = best(() => miss.answer());
  row("rel.answer(), Proxy miss", answerMiss);
  row(
    "rel.newestFirst(), generated method",
    best(() => generated.newestFirst(), SLOW_CALLS),
  );
  row(
    "rel.newestFirst(), Proxy miss",
    best(() => miss.newestFirst(), SLOW_CALLS),
  );

  const feed = (model: Scoped) => model.withDetails().newestFirst().limit(20);
  delegated = 0;
  feed(MissPost as unknown as Scoped);
  const perFeed = delegated;
  const feedGenerated = best(() => feed(Post as unknown as Scoped), SLOW_CALLS);
  const feedMiss = best(() => feed(MissPost as unknown as Scoped), SLOW_CALLS);
  row("withDetails().newestFirst().limit(20), generated", feedGenerated);
  row("withDetails().newestFirst().limit(20), Proxy miss", feedMiss);
  console.log(`delegated calls in one feed chain: ${perFeed}`);
  console.log(`Proxy miss over generated, per call: ${(answerMiss - answerGenerated).toFixed(0)}`);
}

await main();
if (sink === Symbol()) console.log(sink);
