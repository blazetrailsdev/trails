const API = "http://127.0.0.1:8475";

type Stream = "upstream" | "downstream";
type Block<T> = () => T | Promise<T>;

async function api(method: string, path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(`${API}${path}`, {
    method,
    body: body === undefined ? null : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${await response.text()}`);
  return response.status === 204 ? null : await response.json();
}

interface Toxic {
  type: string;
  stream: Stream;
  attributes: Record<string, number>;
}

class ToxicCollection {
  private readonly toxics: Toxic[] = [];

  constructor(private readonly proxies: string[]) {}

  upstream(type: string, attributes: Record<string, number>): this {
    this.toxics.push({ type, stream: "upstream", attributes });
    return this;
  }

  downstream(type: string, attributes: Record<string, number>): this {
    this.toxics.push({ type, stream: "downstream", attributes });
    return this;
  }

  async apply<T>(block: Block<T>): Promise<T> {
    const added: string[] = [];
    try {
      for (const proxy of this.proxies) {
        for (const toxic of this.toxics) {
          const name = `${toxic.type}_${toxic.stream}`;
          await api("POST", `/proxies/${proxy}/toxics`, { name, toxicity: 1.0, ...toxic });
          added.push(`/proxies/${proxy}/toxics/${name}`);
        }
      }
      return await block();
    } finally {
      for (const toxic of added) await api("DELETE", toxic);
    }
  }
}

class ProxyCollection {
  constructor(private readonly names: Promise<string[]>) {}

  async down<T>(block: Block<T>): Promise<T> {
    const names = await this.names;
    try {
      for (const name of names) await api("POST", `/proxies/${name}`, { enabled: false });
      return await block();
    } finally {
      for (const name of names) await api("POST", `/proxies/${name}`, { enabled: true });
    }
  }

  upstream(type: string, attributes: Record<string, number>) {
    return this.toxic((toxics) => toxics.upstream(type, attributes));
  }

  downstream(type: string, attributes: Record<string, number>) {
    return this.toxic((toxics) => toxics.downstream(type, attributes));
  }

  private toxic(add: (toxics: ToxicCollection) => ToxicCollection) {
    return {
      apply: async <T>(block: Block<T>): Promise<T> =>
        await add(new ToxicCollection(await this.names)).apply(block),
    };
  }
}

export const Toxiproxy = {
  get(query: string | RegExp): ProxyCollection {
    const names = api("GET", "/proxies").then((proxies) =>
      Object.keys(proxies as object).filter((name) =>
        typeof query === "string" ? name === query : query.test(name),
      ),
    );
    return new ProxyCollection(names);
  },

  async reset(): Promise<void> {
    await api("POST", "/reset");
  },
};
