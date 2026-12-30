const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const QUEUE_AUTHOR = {
  name: "ci-queue",
  email: "ci-queue@users.noreply.github.com",
  date: "2026-01-01T00:00:00Z",
};
/** What a leg may spend waiting out rate limits in all: its job times out at about 20 minutes. */
const LIMIT_WAIT_MS = 120_000;

export interface Leg {
  index: number;
  count: number;
  /** `ci-queue/<run>/<job>`, the ref prefix every leg of the lane shares. */
  queue: string;
  /** `https://api.github.com/repos/<owner>/<repo>/git`. */
  api: string;
  /** Undefined where there is no token to share a queue with. */
  token: string | undefined;
}

export interface Claims {
  /** Creates the commit the refs point at. Call it before the first `claim`. */
  open(): Promise<void>;
  claim(i: number): Promise<boolean>;
  /** The batches this leg owned in an earlier attempt, and those claimed with no owner recorded, whether or not `open` was refused. */
  rerunBatches(): Promise<Set<number>>;
}

/**
 * The refs a leg of ar-shard-queue.mts claims batches with. A leg moves past
 * batch i only when another leg's claim on it exists, or when GitHub refused
 * this leg's ref write (or limited it for longer than the leg can wait) and i
 * is in another leg's static split, which that leg runs whether it is refused
 * too or still claiming. So no batch is dropped, though one may run twice.
 */
export function shardClaims({ index, count, queue, api, token }: Leg): Claims {
  let shared = token !== undefined;
  let target: string | null = null;
  let ambiguous = false;
  let patience = LIMIT_WAIT_MS;

  async function request(method: string, path: string, body?: unknown): Promise<Response> {
    ambiguous = false;
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(`${api}/${path}`, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/vnd.github+json",
          "x-github-api-version": "2022-11-28",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }).catch((error: unknown) => error as Error);
      const status = response instanceof Response ? response.status : 0;
      const limited =
        response instanceof Response &&
        (status === 429 ||
          (status === 403 &&
            (response.headers.has("retry-after") ||
              response.headers.get("x-ratelimit-remaining") === "0" ||
              /secondary rate limit/i.test(await response.clone().text()))));
      if (response instanceof Response && !limited && status < 500) return response;
      if (method === "POST" && !limited) ambiguous = true;
      if (attempt === 5) {
        if (limited) return response;
        throw new Error(
          `${method} ${path}${body === undefined ? "" : ` ${JSON.stringify(body)}`} failed with ${status}${response instanceof Response ? `: ${await response.text()}` : ""}`,
        );
      }
      const retryAfter = response instanceof Response ? response.headers.get("retry-after") : null;
      const reset = response instanceof Response ? response.headers.get("x-ratelimit-reset") : null;
      const wait = retryAfter
        ? Number(retryAfter) * 1000
        : reset &&
            response instanceof Response &&
            response.headers.get("x-ratelimit-remaining") === "0"
          ? Math.max(0, Number(reset) * 1000 - Date.now())
          : limited
            ? 60_000
            : 2000 * attempt;
      if (limited) {
        if (wait > patience) return response;
        patience -= wait;
      }
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }

  async function refused(what: string, response: Response): Promise<void> {
    console.log(
      `::warning title=AR shard queue::${what} refused with ${response.status} (${await response.text()}); static split from here`,
    );
    shared = false;
  }

  async function open(): Promise<void> {
    if (!shared) return;
    const response = await request("POST", "commits", {
      message: "ci-queue",
      tree: EMPTY_TREE,
      parents: [],
      author: QUEUE_AUTHOR,
      committer: QUEUE_AUTHOR,
    });
    if (response.status === 201) target = ((await response.json()) as { sha: string }).sha;
    else if ([403, 404, 429].includes(response.status)) await refused("the queue commit", response);
    else
      throw new Error(
        `creating the queue commit failed with ${response.status}: ${await response.text()}`,
      );
  }

  async function create(ref: string): Promise<boolean> {
    const response = await request("POST", "refs", { ref: `refs/${ref}`, sha: target });
    if (response.status === 201) return true;
    if (response.status === 422) {
      if (ambiguous)
        console.log(
          `::warning title=AR shard queue::${ref} existed on retry after an unanswered POST; running it here`,
        );
      return ambiguous;
    }
    if ([403, 404, 429].includes(response.status)) {
      await refused(ref, response);
      return ambiguous;
    }
    throw new Error(`creating ${ref} failed with ${response.status}: ${await response.text()}`);
  }

  async function claim(i: number): Promise<boolean> {
    if (shared) {
      if (await create(`${queue}/claim/${i}`)) {
        if (shared) await create(`${queue}/owner/${index}/${i}`);
        return true;
      }
      if (shared) return false;
    }
    return i % count === index - 1;
  }

  async function refsUnder(prefix: string): Promise<string[]> {
    const response = await request("GET", `matching-refs/${queue}/${prefix}?per_page=100`);
    if (!response.ok) throw new Error(`listing ${queue}/${prefix} failed with ${response.status}`);
    return ((await response.json()) as { ref: string }[]).map(({ ref }) =>
      ref.slice(`refs/${queue}/${prefix}`.length),
    );
  }

  async function rerunBatches(): Promise<Set<number>> {
    if (token === undefined) return new Set();
    const owners = (await refsUnder("owner/")).map((rest) => rest.split("/").map(Number));
    const ownedByAnyone = new Set(owners.map(([, i]) => i));
    const mine = owners.filter(([leg]) => leg === index).map(([, i]) => i);
    const orphans = (await refsUnder("claim/")).map(Number).filter((i) => !ownedByAnyone.has(i));
    return new Set([...mine, ...orphans]);
  }

  return { open, claim, rerunBatches };
}
