import { rbInspect } from "@blazetrails/ruby-compat/object";
import type {} from "@blazetrails/vitest-matchers";
import { CommandError } from "@blazetrails/redis";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import { Process } from "@blazetrails/ruby-compat/process";
import { rbFArray, pack } from "@blazetrails/ruby-compat/array";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises, PROTOCOL, type Generic } from "../helper.js";
import { Redis } from "@blazetrails/redis";
import type { SchemaDefinition } from "@blazetrails/redis/commands/modules/search/schema.js";
import {
  Schema,
  IndexDefinition,
  IndexType,
  Index,
  TextField,
  Query,
  AggregateRequest,
  Reducers,
  GeoShapeField,
  Desc,
  Asc,
  AggregateResult,
  HybridResult,
  HybridPostProcessingConfig,
  CombineResultsMethod,
  SortbyField,
  HybridVsimQuery,
  VectorSearchMethods,
  HybridQuery,
  HybridSearchQuery,
  HybridFilter,
  HybridCursorQuery,
  VectorField,
} from "@blazetrails/redis/commands/modules/search.js";
import { eachSlice } from "@blazetrails/ruby-compat/enumerable";
import type { PipelinedConnection } from "@blazetrails/redis/pipeline.js";
import type { SearchOptions } from "@blazetrails/redis/commands/modules/search/miscellaneous.js";
import type { SearchResult } from "@blazetrails/redis/commands/modules/search/result.js";
import { beforeEach, expect, it } from "vitest";

export function Search(t: Generic<Redis>): void {
  const r = () => t.r;
  const indexName = "test_index";
  type Info = Record<string, unknown> & { attributes: unknown[] };
  type Attribute = Record<string, unknown>;

  const isHash = (attr: unknown): attr is Attribute =>
    attr !== null && typeof attr === "object" && !Array.isArray(attr);

  const SEARCH_TIMEOUT_DIM = 8192;
  const SEARCH_TIMEOUT_DOCS = 1500;

  const HYBRID_ITEMS: [number[], string][] = [
    [[1.0, 2.0, 7.0, 8.0], "red shoes"],
    [[1.0, 4.0, 7.0, 8.0], "green shoes with red laces"],
    [[1.0, 2.0, 6.0, 5.0], "red dress"],
    [[2.0, 3.0, 6.0, 5.0], "orange dress"],
    [[5.0, 6.0, 7.0, 8.0], "black shoes"],
  ];

  const now = (): number => Process.clockGettime(Process.CLOCK_MONOTONIC);

  async function waitForIndex(indexName: string, timeout = 5.0): Promise<void> {
    const deadline = now() + timeout;
    for (;;) {
      try {
        const info = await r().ftInfo(indexName);
        if (Number(info!["indexing"]) === 0) break;
      } catch (error) {
        if (!(error instanceof CommandError)) throw error;
      }
      if (now() > deadline) throw new Error(`Timeout waiting for index ${indexName}`);

      await rbFSleep(0.05);
    }
  }

  function infoFieldNames(info: Record<string, unknown> | null): unknown[] {
    return (info as Info).attributes.flatMap((attr) => (isHash(attr) ? Object.values(attr) : attr));
  }

  function infoAttribute(info: Record<string, unknown> | null, identifier: string): Attribute {
    return (info as Info).attributes
      .map((attr) =>
        isHash(attr) ? attr : (Object.fromEntries(eachSlice(attr as unknown[], 2)) as Attribute),
      )
      .find((attr) => attr["identifier"] === identifier)!;
  }

  async function createSearchTimeoutIndex(): Promise<void> {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("description");
      this.vectorField("embedding", "flat", {
        type: "float32",
        dim: SEARCH_TIMEOUT_DIM,
        distanceMetric: "l2",
      });
    });
    await r().createIndex(indexName, schema, { prefix: "search-timeout-item" });
    await waitForIndex(indexName);
  }

  async function addDataForSearchTimeout(): Promise<void> {
    const vectors = [0.1, 0.2, 0.3, 0.4, 0.5].map((v) =>
      pack(Array<number>(SEARCH_TIMEOUT_DIM).fill(v), "f*"),
    );
    for (const batch of eachSlice([...Array(SEARCH_TIMEOUT_DOCS).keys()], 250)) {
      await r().pipelined((pipe: PipelinedConnection) => {
        for (const i of batch) {
          void pipe.hset(`search-timeout-item:${i}`, {
            description: "red shoes",
            embedding: vectors[i % vectors.length],
          });
        }
      });
    }
    await waitForIndex(indexName, 30.0);
  }

  function searchTimeoutQuery(options: SearchOptions = {}): Promise<SearchResult | null> {
    const queryVector = pack(Array<number>(SEARCH_TIMEOUT_DIM).fill(0.25), "f*");
    return r().ftSearch(indexName, `*=>[KNN ${SEARCH_TIMEOUT_DOCS} @embedding $vec]`, {
      params: { vec: queryVector },
      dialect: 2,
      timeout: 1,
      ...options,
    });
  }

  async function withSearchConfig(
    name: string,
    value: unknown,
    blk: () => Promise<unknown>,
  ): Promise<void> {
    const original = ((await r().config("get", name)) as Record<string, string>)[name];
    try {
      await r().config("set", name, value);
      await blk();
    } finally {
      if (original) await r().config("set", name, original);
    }
  }

  function withSingleThreadedSearch(blk: () => Promise<unknown>): Promise<void> {
    return withSearchConfig("search-workers", 0, blk);
  }

  function f32(...values: (number | number[])[]): Uint8Array {
    return pack(values.flat(), "f*");
  }

  async function createHybridIndex({ dim = 4 }: { dim?: number } = {}): Promise<void> {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("description");
      this.numericField("price");
      this.tagField("color");
      this.tagField("item_type");
      this.numericField("size");
      this.vectorField("embedding", "FLAT", { type: "FLOAT32", dim, distanceMetric: "L2" });
    });
    await r().ftCreate(indexName, schema, {
      definition: new IndexDefinition({ prefix: ["item:"] }),
    });
  }

  async function addHybridData({ sets = 2 }: { sets?: number } = {}): Promise<void> {
    let index = 0;
    for (let i = 0; i < sets; i++) {
      for (const [vec, description] of HYBRID_ITEMS) {
        await r().hset(
          `item:${index}`,
          "description",
          description,
          "embedding",
          f32(vec),
          "price",
          15 + (index % 4),
          "color",
          description.split(" ")[0],
          "item_type",
          description.split(" ")[1],
          "size",
          10 + (index % 3),
        );
        index += 1;
      }
    }
    await waitForIndex(indexName);
  }

  function hybridQuery({
    search,
    vectorField = "@embedding",
    vectorData = "$vec",
  }: {
    search: string;
    vectorField?: string;
    vectorData?: string;
  }): HybridQuery {
    return new HybridQuery(
      new HybridSearchQuery(search),
      new HybridVsimQuery({ vectorFieldName: vectorField, vectorData }),
    );
  }

  async function svsKnn({
    attrs,
    vectors,
    k,
  }: {
    attrs: Record<string, unknown>;
    vectors: number[][];
    k: number;
  }): Promise<SearchResult | null> {
    try {
      await r().ftDropindex(indexName, { deleteDocuments: true });
    } catch (error) {
      if (!(error instanceof CommandError)) throw error;
    }
    await r().flushdb();
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.vectorField("v", "SVS-VAMANA", attrs);
    });
    await r().ftCreate(indexName, schema, { prefix: "svs" });
    for (const [i, vec] of vectors.entries()) await r().hset(`svs:${i}`, "v", f32(vec));
    await waitForIndex(indexName);
    return r().ftSearch(indexName, `*=>[KNN ${k} @v $vec AS score]`, {
      params: { vec: f32(vectors[0]) },
      noContent: true,
    });
  }

  beforeEach(async () => {
    await t.requireModule("search");
    await r().select(0);

    for (const index of (await r().call("FT._LIST")) as string[]) {
      try {
        await r().ftDropindex(index);
      } catch (error) {
        if (!(error instanceof CommandError)) throw error;
      }
    }
    await r().flushdb();
  });

  it("add and search", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
      this.textField("body");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "hsh2" });

    await index.add("doc1", { title: "Hello", body: "World" });
    await index.add("doc2", { title: "Goodbye", body: "World" });

    let result = await index.search("Hello");
    expect(result!.total).toBe(1);
    expect(result!.get(0)!.id).toBe("doc1");

    result = await index.search("World");
    expect(result!.total).toBe(2);
    expect([...result!].map((e) => e.id)).toContain("doc1");
    expect([...result!].map((e) => e.id)).toContain("doc2");
  });

  it("delete document", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "doc" });

    await index.add("doc1", { title: "Test Document" });
    expect((await index.search("Test"))!.total).toBe(1);

    await r().del("doc:doc1");
    expect((await index.search("Test"))!.total).toBe(0);
  });

  it("index add to json index", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("$.brand", { as: "brand" });
      this.numericField("$.price", { as: "price" });
    });
    const index = await r().createIndex(indexName, schema, {
      definition: new IndexDefinition({ prefix: ["bike:"], indexType: IndexType.JSON }),
    });
    await index.add("1", { brand: "Velorim", price: 270 });
    await waitForIndex(indexName);

    expect(await r().jsonGet("bike:1")).toEqual({ brand: "Velorim", price: 270 });
    const result = await index.search("@brand:Velorim");
    expect(result!.total).toBe(1);
    expect(result!.get(0)!.id).toBe("1");
  });

  it("index add to json index via storage type with typeless definition", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("$.brand", { as: "brand" });
    });

    const index = await r().createIndex(indexName, schema, {
      storageType: "json",
      definition: new IndexDefinition({ prefix: ["bike:"] }),
    });
    await index.add("1", { brand: "Velorim" });
    await waitForIndex(indexName);

    expect(await r().jsonGet("bike:1")).toEqual({ brand: "Velorim" });
    const result = await index.search("@brand:Velorim");
    expect(result!.total).toBe(1);
    expect(result!.get(0)!.id).toBe("1");
  });

  it("index add to nested json index with full document shape", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("$.user.name", { as: "name" });
    });
    const index = await r().createIndex(indexName, schema, {
      definition: new IndexDefinition({ prefix: ["person:"], indexType: IndexType.JSON }),
    });

    await index.add("1", { user: { name: "Ann" } });
    await waitForIndex(indexName);

    expect(await r().jsonGet("person:1")).toEqual({ user: { name: "Ann" } });
    const result = await index.search("@name:Ann");
    expect(result!.total).toBe(1);
    expect(result!.get(0)!.id).toBe("1");
  });

  it("index uses definition prefix for add and search", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
    });
    const index = await r().createIndex(indexName, schema, {
      definition: new IndexDefinition({ prefix: ["doc:"], indexType: IndexType.HASH }),
    });
    await index.add("1", { title: "hello" });
    await waitForIndex(indexName);

    expect(await r().exists("doc:1")).toBe(1);

    const result = await index.search("hello");
    expect(result!.total).toBe(1);
    expect(result!.get(0)!.id).toBe("1");
  });

  it("create index with schema", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
      this.numericField("price");
    });

    const index = await r().createIndex(indexName, schema, { prefix: "docs" });

    expect(index).toBeInstanceOf(Index);
    expect(index.name).toEqual(indexName);

    const info = await r().ftInfo(indexName);
    expect(info!["index_name"]).toEqual(indexName);
  });

  it("alter schema", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
    });
    await r().createIndex(indexName, schema);

    const newField = new TextField("body");
    expect(await r().ftAlter(indexName, newField)).toBe("OK");

    const info = await r().ftInfo(indexName);
    expect(infoFieldNames(info)).toContain("title");
    expect(infoFieldNames(info)).toContain("body");
  });

  it("query return resets stale decode flags", async () => {
    const query = new Query("*").returnField("brand", { decodeField: true });
    expect(query.returnFieldsDecode).toEqual({ brand: true });

    query.return("brand", "price");
    expect(query.returnFieldsDecode).toBeEmpty();
  });

  it("index search empty return fields keeps query return", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
      this.textField("body");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "ret2" });
    await index.add("1", { title: "hello", body: "world" });
    await waitForIndex(indexName);

    const query = new Query("hello").return("title");
    const doc = (await index.search(query, { returnFields: [] }))!.get(0)!;
    expect(doc.get("title")).toBe("hello");
    expect(doc.get("body")).toBeNull();
  });

  it("index search per call false disables query flag", async () => {
    const index = await r().createIndex(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.textField("title");
      }),
      { prefix: "ovr" },
    );
    await index.add("1", { title: "hello" });
    await waitForIndex(indexName);

    const query = new Query("hello").noContent();
    expect((await index.search(query))!.get(0)!.attributes).toBeEmpty();

    expect((await index.search(query, { nocontent: false }))!.get(0)!.get("title")).toBe("hello");
  });

  it("index search does not persist per call options", async () => {
    const index = await r().createIndex(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.textField("title");
      }),
      { prefix: "reuse" },
    );
    await index.add("1", { title: "hello" });
    await waitForIndex(indexName);

    const query = new Query("hello");
    const withNocontent = await index.search(query, { nocontent: true });
    const withoutNocontent = await index.search(query);

    expect(withNocontent!.get(0)!.attributes).toBeEmpty();
    expect(withoutNocontent!.get(0)!.get("title")).toBe("hello");
  });

  it("index alter adds field", async () => {
    const index = await r().createIndex(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.textField("title");
      }),
      { prefix: "alt" },
    );
    expect(await index.alter(new TextField("body"))).toBe("OK");

    await index.add("doc1", { title: "hello", body: "world" });
    await waitForIndex(indexName);
    expect((await index.search("@body:world"))!.total).toBe(1);
  });

  it("ft info", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
    });
    await r().createIndex(indexName, schema, { prefix: "ftinfo" });

    const info = await r().ftInfo(indexName);
    expect(info!["index_name"]).toEqual(indexName);
    expect(Number(info!["num_docs"])).toBeGreaterThanOrEqual(0);
    expect(infoFieldNames(info)).toContain("title");
  });

  it("drop index", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
    });

    await r().createIndex(indexName, schema, { prefix: "testdrop" });
    await r().hset("testdrop:doc1", "title", "hello");
    expect(await r().exists("testdrop:doc1")).toBe(1);

    expect(await r().ftDropindex(indexName, { deleteDocuments: false })).toBe("OK");
    expect(await r().exists("testdrop:doc1")).toBe(1);
    await r().del("testdrop:doc1");

    await r().createIndex(indexName, schema, { prefix: "testdrop2" });
    await r().hset("testdrop2:doc3", "title", "foo");
    expect(await r().exists("testdrop2:doc3")).toBe(1);

    expect(await r().ftDropindex(indexName, { deleteDocuments: true })).toBe("OK");
    expect(await r().exists("testdrop2:doc3")).toBe(0);
  });

  it("query builder", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
      this.tagField("category");
      this.numericField("score");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "hsh24" });

    await index.add("doc1", { title: "Hello World", category: "greeting", score: 0.5 });
    await index.add("doc2", { title: "Goodbye World", category: "farewell", score: 1.0 });

    const query = Query.build(function (this: Query) {
      this.and_(() => {
        this.tag("category").eq("greeting");
        this.text("title").match("Hel*", { raw: true });
      });
    });
    query.filter("score", 0.3, "+inf");

    const result = await index.search(query);
    expect(result!.total).toBe(1);
    expect(result!.get(0)!.id).toBe("doc1");
  });

  it("text match multi word pattern is scoped to field", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
      this.textField("body");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "tm" });
    await index.add("doc1", { title: "hello world", body: "nothing" });

    await index.add("doc2", { title: "hello", body: "world" });
    await waitForIndex(indexName);

    const result = await index.search(function (this: Query) {
      this.text("title").match("hello world");
    });
    expect(result!.total).toBe(1);
    expect(result!.get(0)!.id).toBe("doc1");
  });

  it("tag eq escapes special characters", async () => {
    const index = await r().createIndex(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.tagField("category");
      }),
      { prefix: "tge" },
    );
    await index.add("1", { category: "a|b" });
    await index.add("2", { category: "b" });
    await waitForIndex(indexName);

    const result = await index.search(function (this: Query) {
      this.tag("category").eq("a|b");
    });
    expect([...result!].map((e) => e.id)).toEqual(["1"]);
  });

  it("text match escapes wildcard unless raw", async () => {
    const index = await r().createIndex(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.textField("title");
      }),
      { prefix: "wc" },
    );
    await index.add("1", { title: "hello" });
    await index.add("2", { title: "help" });
    await waitForIndex(indexName);

    expect(
      (await index.search(function (this: Query) {
        this.text("title").match("hel*");
      }))!.total,
    ).toBe(0);

    expect(
      (await index.search(function (this: Query) {
        this.text("title").match("hel*", { raw: true });
      }))!.total,
    ).toBe(2);
  });

  it("numeric predicate rejects non numeric values", async () => {
    const index = await r().createIndex(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.numericField("price");
      }),
      { prefix: "nm" },
    );

    await expect(async () => {
      await index.search(function (this: Query) {
        this.numeric("price").gt("5 | @x:{y}");
      });
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      await index.search(function (this: Query) {
        this.numeric("price").between("a", 10);
      });
    }).rejects.toThrow(ArgumentError);
  });

  it("query with or predicates", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
      this.tagField("category");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "hsh27" });

    await index.add("doc1", { title: "Hello World", category: "greeting" });
    await index.add("doc2", { title: "Hello Redis", category: "tech" });
    await index.add("doc3", { title: "Goodbye World", category: "farewell" });

    const query = Query.build(function (this: Query) {
      this.or_(() => {
        this.text("title").match("Hello*", { raw: true });
        this.tag("category").eq("farewell");
      });
    });

    const result = await index.search(query);
    expect(result!.total).toBe(3);
    expect([...result!].map((e) => e.id).sort()).toEqual(["doc1", "doc2", "doc3"]);
  });

  it("complex nested query", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
      this.tagField("category");
      this.textField("author");
      this.numericField("score");
      this.numericField("year");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "book" });

    await index.add("book1", {
      title: "Redis in Action",
      category: "programming",
      author: "Josiah Carlson",
      score: 4.5,
      year: 2013,
    });
    await index.add("book2", {
      title: "Redis Essentials",
      category: "database",
      author: "Maxwell",
      score: 4.0,
      year: 2015,
    });
    await index.add("book3", {
      title: "Redis Cookbook",
      category: "programming",
      author: "Tiago",
      score: 3.5,
      year: 2011,
    });
    await index.add("book4", {
      title: "Learning Redis",
      category: "database",
      author: "Vinoo Das",
      score: 4.2,
      year: 2015,
    });

    const query = Query.build(function (this: Query) {
      this.or_(() => {
        this.and_(() => {
          this.text("title").match("Redis*", { raw: true });
          this.or_(() => {
            this.tag("category").eq("programming");
            this.and_(() => {
              this.tag("category").eq("database");
              this.numeric("year").gt(2014);
            });
          });
          this.numeric("score").gt(4.0);
        });
        this.and_(() => {
          this.numeric("score").between(4.5, 5.0);
          this.text("author").match("Josiah Carlson");
        });
      });
    });

    const result = await index.search(query);
    expect(result!.total).toBe(2);
    expect([...result!].map((e) => e.id).sort()).toEqual(["book1", "book4"]);
  });

  it("query methods with return and scores", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
      this.tagField("category");
      this.numericField("price");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "product" });

    await index.add("prod1", { title: "iPhone", category: "electronics", price: 999 });
    await index.add("prod2", { title: "Galaxy", category: "electronics", price: 799 });
    await index.add("prod3", { title: "Book", category: "literature", price: 15 });

    const query = new Query("@category:{electronics}")
      .filter("price", 0, 800)
      .paging(0, 10)
      .sortBy("price", "desc")
      .return("title", "price")
      .withScores();

    const result = await index.search(query);
    expect(result!.total).toBe(1);
    expect(result!.get(0)!.id).toBe("prod2");
    expect(result!.get(0)!.score).not.toBeNull();
    expect(result!.get(0)!.get("title")).toBe("Galaxy");
    expect(result!.get(0)!.get("price")).toBe("799");
  });

  it("comprehensive query sorted", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title", { weight: 5.0 });
      this.tagField("category");
      this.numericField("price", { sortable: true });
      this.textField("description");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "comp" });

    await index.add("prod1", {
      title: "iPhone 12",
      category: "electronics",
      price: 999,
      description: "Latest model",
    });
    await index.add("prod2", {
      title: "Samsung Galaxy",
      category: "electronics",
      price: 799,
      description: "Android flagship",
    });
    await index.add("prod3", {
      title: "Kindle",
      category: "electronics",
      price: 129,
      description: "E-reader",
    });
    await index.add("prod4", {
      title: "Harry Potter",
      category: "books",
      price: 15,
      description: "Fantasy novel",
    });

    const query = Query.build(function (this: Query) {
      this.or_(() => {
        this.and_(() => {
          this.text("title").match("iPhone|Galaxy", { raw: true });
          this.tag("category").eq("electronics");
        });
        this.and_(() => {
          this.text("description").match("reader");
          this.numeric("price").between(100, 200);
        });
      });
    });
    query.filter("price", 0, 1000).paging(0, 5).sortBy("price", "desc").return("title", "price");

    const result = await index.search(query);
    expect(result!.total).toBe(3);

    const ids = [...result!].map((e) => e.id);
    expect(ids).toEqual(["prod1", "prod2", "prod3"]);
    const prices = [...result!].map((doc) => Number(doc.get("price")));
    expect(prices).toEqual([...prices].sort((a, b) => a - b).reverse());
  });

  it("ft search nocontent", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "hsh4" });
    await index.add("doc1", { title: "Hello" });
    await index.add("doc2", { title: "Hello" });
    await waitForIndex(indexName);

    const result = await index.search("Hello", { nocontent: true });
    expect(result!.total).toBe(2);
    expect([...result!].map((e) => e.id).sort()).toEqual(["doc1", "doc2"]);
    expect(result!.get(0)!.attributes).toBeEmpty();
  });

  it("ft search limit", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "hshlimit" });
    await index.add("doc1", { title: "Hello" });
    await index.add("doc2", { title: "Hello" });
    await waitForIndex(indexName);

    const result = await r().ftSearch(indexName, "Hello", { limit: [0, 1] });
    expect(result!.total).toBe(2);
    expect(result!.length).toBe(1);
  });

  it("ft search with scores", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "hshscore" });
    await index.add("doc1", { title: "Hello" });
    await waitForIndex(indexName);

    const result = await index.search("Hello", { withScores: true });
    expect(result!.total).toBe(1);
    expect(result!.get(0)!.score).not.toBeNull();
  });

  it("ft search with return", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
      this.textField("body");
      this.numericField("price");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "hsh8" });
    await index.add("doc1", { title: "Shirt", body: "Blue", price: 15 });

    const result = await index.search("Shirt", { returnFields: ["title", "price"] });
    expect(result!.total).toBe(1);
    expect(result!.get(0)!.id).toBe("doc1");
    expect(result!.get(0)!.attributes).toEqual({ title: "Shirt", price: "15" });
  });

  it("ft search with summarize", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
      this.textField("body");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "hsh_summ" });
    await index.add("doc1", { title: "Summarize", body: "This is a long text for summarization." });

    const result = await index.search("summarization", {
      summarize: { fields: ["body"], len: 2, separator: "..." },
    });
    expect(result!.total).toBe(1);
    expect(result!.get(0)!.id).toBe("doc1");
    expect(result!.get(0)!.get("body")).toContain("summarization");
  });

  it("ft search with highlight", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
      this.textField("body");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "hsh_high" });
    await index.add("doc1", { title: "Highlight", body: "Text to highlight." });

    const result = await index.search("highlight", {
      highlight: { fields: ["body"], tags: ["<b>", "</b>"] },
    });
    expect(result!.total).toBe(1);
    expect(result!.get(0)!.get("body")).toContain("<b>highlight</b>");
  });

  it("ft search sortby", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.numericField("price", { sortable: true });
    });
    await r().createIndex("sort_idx", schema, { prefix: "hsh_sorttest" });
    await r().hset("hsh_sorttest:1", "price", 10);
    await r().hset("hsh_sorttest:2", "price", 5);
    await waitForIndex("sort_idx");

    const result = await r().ftSearch("sort_idx", "*", { sortBy: "price", asc: true });
    expect(result!.get(0)!.id).toBe("hsh_sorttest:2");
  });

  it("ft search with scorer", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("description");
    });
    await r().createIndex(indexName, schema, { prefix: "hsh_scorer" });
    await r().hset("hsh_scorer:doc1", "description", "The quick brown fox jumps over the lazy dog");
    await r().hset("hsh_scorer:doc2", "description", "Quick alice was beginning to get very tired");
    await waitForIndex(indexName);

    const result = await r().ftSearch(indexName, "quick", { scorer: "TFIDF", withScores: true });
    expect(result!.total).toBe(2);
    expect(result!.get(0)!.id.startsWith("hsh_scorer:")).toBeTruthy();
    expect(Number(result!.get(0)!.score)).toBeGreaterThanOrEqual(0);
  });

  it("ft aggregate", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
      this.textField("body");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "hsh6" });
    await index.add("doc1", { title: "Hello", body: "World" });
    await index.add("doc2", { title: "Hello", body: "Redis" });
    await waitForIndex(indexName);

    const result = await index.aggregate(
      "*",
      "GROUPBY",
      1,
      "@title",
      "REDUCE",
      "COUNT",
      0,
      "AS",
      "count",
    );
    expect(result!.length).toBe(1);
    expect(result!.get(0)!).toEqual({ title: "Hello", count: "2" });
  });

  it("ft aggregate groupby with request", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.numericField("random_num");
      this.textField("title");
      this.textField("parent");
    });
    await r().createIndex(indexName, schema, { prefix: "grouptest" });
    await r().hset("grouptest:search", { title: "RediSearch", parent: "redis", random_num: 10 });
    await r().hset("grouptest:ai", { title: "RedisAI", parent: "redis", random_num: 3 });
    await r().hset("grouptest:json", { title: "RedisJson", parent: "redis", random_num: 8 });
    await waitForIndex(indexName);

    const req = new AggregateRequest("redis").groupBy("@parent", Reducers.count());
    const res = await r().ftAggregate(indexName, req);
    expect(res!.length).toBe(1);
    expect(res!.get(0)!["parent"]).toBe("redis");
    expect(Object.values(res!.get(0)!)).toContain("3");
  });

  it("ft aggregate apply", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("primary_key", { sortable: true });
      this.numericField("created", { sortable: true });
    });
    await r().createIndex(indexName, schema, { prefix: "applytest" });
    await r().hset("applytest:doc1", { primary_key: "9::362330", created: "100" });
    await r().hset("applytest:doc2", { primary_key: "9::362329", created: "200" });
    await waitForIndex(indexName);

    const req = new AggregateRequest("*").apply({ created_times_ten: "@created * 10" });
    const res = await r().ftAggregate(indexName, req);
    const values = res!.rows
      .map((row) => row["created_times_ten"])
      .filter((e) => e != null)
      .sort();
    expect(values).toEqual(["1000", "2000"]);
  });

  it("ft aggregate filter and sort", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("name", { sortable: true });
      this.numericField("age", { sortable: true });
    });
    await r().createIndex(indexName, schema, { prefix: "filtertest" });
    await r().hset("filtertest:doc1", { name: "bar", age: "25" });
    await r().hset("filtertest:doc2", { name: "foo", age: "19" });
    await waitForIndex(indexName);

    const req = new AggregateRequest("*").filter("@age > 15").sortBy("@age");
    const res = await r().ftAggregate(indexName, req);
    expect(res!.length).toBe(2);
    expect(res!.get(0)!["age"]).toBe("19");
    expect(res!.get(1)!["age"]).toBe("25");
  });

  it("ft aggregate load", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("t1");
      this.textField("t2");
    });
    await r().createIndex(indexName, schema, { prefix: "loadtest" });
    await r().hset("loadtest:doc1", { t1: "hello", t2: "world" });
    await waitForIndex(indexName);

    const req = new AggregateRequest("*").load("t1");
    const res = await r().ftAggregate(indexName, req);
    expect(res!.get(0)!["t1"]).toBe("hello");
  });

  it("vector similarity knn", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.vectorField("embedding", "flat", { type: "float32", dim: 4, distanceMetric: "l2" });
      this.tagField("tag");
    });
    await r().createIndex(indexName, schema);

    await r().hset("doc1", { embedding: pack([0.1, 0.9, 0.2, 0.8], "f*"), tag: "a" });
    await r().hset("doc2", { embedding: pack([0.2, 0.8, 0.3, 0.7], "f*"), tag: "b" });
    await r().hset("doc3", { embedding: pack([0.8, 0.2, 0.7, 0.3], "f*"), tag: "c" });
    await waitForIndex(indexName);

    const queryVector = pack([0.15, 0.85, 0.25, 0.75], "f*");

    let result = await r().ftSearch(indexName, "(*)=>[KNN 2 @embedding $query_vector]", {
      params: { query_vector: queryVector },
      dialect: 2,
    });
    expect(result!.total).toBe(2);
    for (const id of [...result!].map((e) => e.id)) {
      expect(["doc1", "doc2"]).toContainEqual(id);
    }

    result = await r().ftSearch(indexName, "(@tag:{a})=>[KNN 1 @embedding $query_vector]", {
      params: { query_vector: queryVector },
      dialect: 2,
    });
    expect(result!.total).toBe(1);
    expect(result!.get(0)!.id).toBe("doc1");
  });

  it("hybrid search knn", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
      this.vectorField("embedding", "flat", { type: "float32", dim: 2, distanceMetric: "cosine" });
    });
    await r().createIndex(indexName, schema);

    await r().hset("doc1", { title: "foo", embedding: pack([0.1, 0.9], "f*") });
    await r().hset("doc2", { title: "bar", embedding: pack([0.8, 0.2], "f*") });
    await waitForIndex(indexName);

    const result = await r().ftSearch(indexName, "(*)=>[KNN 2 @embedding $query_vector]", {
      params: { query_vector: pack([0.1, 0.9], "f*") },
      dialect: 2,
    });
    expect(result!.total).toBe(2);
  });

  it("ft search query with timeout", async () => {
    await createSearchTimeoutIndex();
    await addDataForSearchTimeout();

    const result = await searchTimeoutQuery();

    expect(result!.total).toBeTypeOf("number");
    expect(result!.total).toBeGreaterThanOrEqual(0);

    if (PROTOCOL === 3) {
      expect(
        result!.warnings.some((warning) => warning.includes("Timeout limit was reached")),
        `expected a timeout warning, got: ${JSON.stringify(result!.warnings)}`,
      ).toBeTruthy();
    } else {
      expect(result!.warnings).toEqual([]);
    }
  });

  it("ft search query with timeout fail policy", () =>
    t.targetVersion("8.9", async () => {
      await createSearchTimeoutIndex();
      await addDataForSearchTimeout();

      await withSingleThreadedSearch(
        async () =>
          await withSearchConfig(
            "search-on-timeout",
            "fail",
            async () =>
              await expect(async () => {
                await searchTimeoutQuery();
              }).rejects.toThrow(CommandError),
          ),
      );
    }));

  it("ft search query with timeout return strict policy", () =>
    t.targetVersion("8.9", async () => {
      await createSearchTimeoutIndex();
      await addDataForSearchTimeout();

      await withSingleThreadedSearch(
        async () =>
          await withSearchConfig("search-on-timeout", "return-strict", async () => {
            const result = await searchTimeoutQuery();

            expect(result!.total).toBeTypeOf("number");
            if (PROTOCOL === 3) {
              expect(
                result!.warnings.some((warning) => warning.includes("Timeout limit was reached")),
                `expected a timeout warning, got: ${JSON.stringify(result!.warnings)}`,
              ).toBeTruthy();
            }
          }),
      );
    }));

  it("ft sugadd and sugget", async () => {
    await r().ftSugadd("ac", "hello world", 1.0);
    expect(await r().ftSugget("ac", "he", { fuzzy: true, max: 10 })).toEqual(["hello world"]);
  });

  it("ft sugdel and suglen", async () => {
    await r().ftSugadd("ac", "hello world", 1.0);
    expect(await r().ftSuglen("ac")).toBe(1);
    await r().ftSugdel("ac", "hello world");
    expect(await r().ftSuglen("ac")).toBe(0);
  });

  it("ft dictadd del dump", async () => {
    expect(await r().ftDictadd("test_dict", "term1", "term2")).toBe(2);
    expect(await r().ftDictdel("test_dict", "term1")).toBe(1);
    expect(await r().ftDictdump("test_dict")).toEqual(["term2"]);
  });

  it("ft tagvals", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.tagField("category");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "hsh12" });
    await index.add("doc1", { category: "A,B" });
    await index.add("doc2", { category: "C" });

    expect((await r().ftTagvals(indexName, "category")).sort()).toEqual(["a", "b", "c"]);
  });

  it("ft spellcheck", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
    });
    const index = await r().createIndex(indexName, schema);
    await index.add("doc1", { title: "hello" });
    await waitForIndex(indexName);

    const result = (await r().ftSpellcheck(indexName, "hell"))!;
    expect(Object.keys(result)).toContain("hell");
    const suggestions = result["hell"].map((s) => s["suggestion"]);
    expect(suggestions).toContain("hello");
  });

  it("index spellcheck accepts keyword options", async () => {
    const index = await r().createIndex(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.textField("title");
      }),
    );
    await index.add("doc1", { title: "hello" });
    await waitForIndex(indexName);

    const result = (await index.spellcheck("hell", { distance: 2 }))!;
    const suggestions = result["hell"].map((s) => s["suggestion"]);
    expect(suggestions).toContain("hello");
  });

  it("ft synupdate and syndump", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("name");
    });
    await r().ftCreate(indexName, schema);

    await r().ftSynupdate(indexName, "group1", "guy", "dude");
    await r().ftSynupdate(indexName, "group1", "boy");

    expect(await r().ftSyndump(indexName)).toEqual({
      guy: ["group1"],
      dude: ["group1"],
      boy: ["group1"],
    });
  });

  it("index synupdate and syndump", async () => {
    const index = await r().createIndex(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.textField("name");
      }),
    );

    await index.synupdate("group1", "guy", "dude");
    await index.synupdate("group1", "boy");

    expect(await index.syndump()).toEqual({ guy: ["group1"], dude: ["group1"], boy: ["group1"] });
  });

  it("ft alias add update del", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "alias_test" });
    const aliasName = "test_alias";

    expect(await r().ftAliasadd(aliasName, indexName)).toBeTruthy();
    await index.add("doc1", { title: "test" });
    expect((await r().ftSearch(aliasName, "test"))!.total).toBe(1);

    await r().createIndex(
      "new_index",
      Schema.build(function (this: SchemaDefinition) {
        this.textField("title");
      }),
    );
    expect(await r().ftAliasupdate(aliasName, "new_index")).toBeTruthy();
    expect(await r().ftAliasdel(aliasName)).toBeTruthy();
    await r().ftDropindex("new_index");
  });

  it("ft aliaslist", () =>
    t.targetVersion("8.9", async () => {
      const schema = Schema.build(function (this: SchemaDefinition) {
        this.textField("title");
      });
      await r().createIndex(indexName, schema);

      expect(await r().ftAliaslist(indexName)).toEqual([]);

      await r().ftAliasadd("alias1", indexName);
      await r().ftAliasadd("alias2", indexName);

      expect((await r().ftAliaslist(indexName)).sort()).toEqual(["alias1", "alias2"]);

      await r().ftAliasdel("alias1");
      expect(await r().ftAliaslist(indexName)).toEqual(["alias2"]);

      await expect(async () => {
        await r().ftAliaslist("nonexistent-index");
      }).rejects.toThrow(CommandError);
    }));

  it("ft search numeric and geo filters", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("txt");
      this.numericField("num");
      this.geoField("loc");
    });
    await r().ftCreate(indexName, schema);
    await r().hset("doc1", "txt", "foo bar", "num", 3.141, "loc", "-0.441,51.458");
    await r().hset("doc2", "txt", "foo baz", "num", 2, "loc", "-0.1,51.2");
    await waitForIndex(indexName);

    let res = await r().ftSearch(indexName, "foo", { filter: [["num", 0, 2]], noContent: true });
    expect(res!.total).toBe(1);
    expect(res!.get(0)!.id).toBe("doc2");

    res = await r().ftSearch(indexName, "foo", {
      filter: [["num", "(2", "+inf"]],
      noContent: true,
    });
    expect(res!.total).toBe(1);
    expect(res!.get(0)!.id).toBe("doc1");

    res = await r().ftSearch(indexName, "foo", {
      geoFilter: [["loc", -0.44, 51.45, 10, "km"]],
      noContent: true,
    });
    expect(res!.total).toBe(1);
    expect(res!.get(0)!.id).toBe("doc1");

    res = await r().ftSearch(indexName, "foo", {
      geoFilter: [["loc", -0.44, 51.45, 100, "km"]],
      noContent: true,
    });
    expect(res!.total).toBe(2);
  });

  it("ft search geo radius with params", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.geoField("g");
    });
    await r().ftCreate(indexName, schema);
    await r().hset("doc1", "g", "29.69465,34.95126");
    await r().hset("doc2", "g", "29.69350,34.94737");
    await r().hset("doc3", "g", "29.68746,34.94882");
    await waitForIndex(indexName);

    const res = await r().ftSearch(indexName, "@g:[$lon $lat $radius $units]", {
      params: { lon: 29.69465, lat: 34.95126, radius: 1000, units: "km" },
    });
    expect(res!.total).toBe(3);
  });

  it("geoshape within and contains", () =>
    t.targetVersion("7.4", async () => {
      const schema = Schema.build(function (this: SchemaDefinition) {
        this.geoshapeField("geom", GeoShapeField.FLAT);
      });
      await r().ftCreate(indexName, schema);
      await r().hset("small", "geom", "POLYGON((1 1, 1 100, 100 100, 100 1, 1 1))");
      await r().hset("large", "geom", "POLYGON((1 1, 1 200, 200 200, 200 1, 1 1))");
      await waitForIndex(indexName);

      const within = await r().ftSearch(indexName, "@geom:[WITHIN $poly]", {
        params: { poly: "POLYGON((0 0, 0 150, 150 150, 150 0, 0 0))" },
        dialect: 3,
      });
      expect([...within!].map((e) => e.id)).toEqual(["small"]);

      const contains = await r().ftSearch(indexName, "@geom:[CONTAINS $poly]", {
        params: { poly: "POLYGON((2 2, 2 50, 50 50, 50 2, 2 2))" },
        dialect: 3,
      });
      expect([...contains!].map((e) => e.id).sort()).toEqual(["large", "small"]);
    }));

  it("geoshape field index missing", async () => {
    const fieldArgs = Schema.build(function (this: SchemaDefinition) {
      this.geoshapeField("geom", { indexMissing: true });
    }).fields[0].toArgs();
    expect(fieldArgs).toEqual(["geom", "GEOSHAPE", "INDEXMISSING"]);

    await t.targetVersion("7.4", async () => {
      const schema = Schema.build(function (this: SchemaDefinition) {
        this.textField("name");
        this.geoshapeField("geom", GeoShapeField.FLAT, { indexMissing: true });
      });
      await r().ftCreate(indexName, schema);
      await r().hset("has", "name", "a", "geom", "POLYGON((1 1, 1 10, 10 10, 10 1, 1 1))");
      await r().hset("missing", "name", "b");
      await waitForIndex(indexName);

      const result = await r().ftSearch(indexName, "ismissing(@geom)", {
        dialect: 2,
        noContent: true,
      });
      expect([...result!].map((e) => e.id)).toEqual(["missing"]);
    });
  });

  it("create index with stopwords", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("txt");
    });
    await r().ftCreate(indexName, schema, { stopwords: ["foo", "bar", "baz"] });
    await r().hset("doc1", "txt", "foo bar");
    await r().hset("doc2", "txt", "hello world");
    await waitForIndex(indexName);

    expect((await r().ftSearch(indexName, "foo bar", { noContent: true }))!.total).toBe(0);
    expect((await r().ftSearch(indexName, "foo bar hello world", { noContent: true }))!.total).toBe(
      1,
    );
  });

  it("tag field case sensitivity", async () => {
    await r().ftCreate(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.tagField("t");
      }),
      { prefix: "ci" },
    );
    await r().hset("ci:1", "t", "HELLO");
    await r().hset("ci:2", "t", "hello");
    await waitForIndex(indexName);
    expect((await r().ftSearch(indexName, "@t:{HELLO}"))!.total).toBe(2);

    await r().ftDropindex(indexName, { deleteDocuments: true });

    await r().ftCreate(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.tagField("t", { caseSensitive: true });
      }),
      { prefix: "cs" },
    );
    await r().hset("cs:1", "t", "HELLO");
    await r().hset("cs:2", "t", "hello");
    await waitForIndex(indexName);
    const res = await r().ftSearch(indexName, "@t:{HELLO}");
    expect(res!.total).toBe(1);
    expect(res!.get(0)!.id).toBe("cs:1");
  });

  it("phonetic matcher", async () => {
    await r().ftCreate(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.textField("name");
      }),
      { prefix: "noph" },
    );
    await r().hset("noph:1", "name", "Jon");
    await r().hset("noph:2", "name", "John");
    await waitForIndex(indexName);

    expect((await r().ftSearch(indexName, "Jon"))!.total).toBe(1);

    await r().ftDropindex(indexName, { deleteDocuments: true });

    await r().ftCreate(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.textField("name", { phonetic: "dm:en" });
      }),
      { prefix: "ph" },
    );
    await r().hset("ph:1", "name", "Jon");
    await r().hset("ph:2", "name", "John");
    await waitForIndex(indexName);

    expect((await r().ftSearch(indexName, "Jon"))!.total).toBe(2);
  });

  it("search with indonesian language", () =>
    t.targetVersion("8.9", async () => {
      const schema = Schema.build(function (this: SchemaDefinition) {
        this.textField("content");
      });
      const definition = new IndexDefinition({ prefix: ["doc:"], language: "indonesian" });
      await r().ftCreate(indexName, schema, { definition: definition });
      await r().hset("doc:1", "content", "mereka membaca buku di perpustakaan");
      await waitForIndex(indexName);

      const result = await r().ftSearch(indexName, "baca", {
        language: "indonesian",
        noContent: true,
      });
      expect(result!.total).toBe(1);
      expect(result!.get(0)!.id).toBe("doc:1");
    }));

  it("withsuffixtrie reflected in info", async () => {
    await r().ftCreate(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.textField("t", { withsuffixtrie: true });
      }),
    );
    await waitForIndex(indexName);

    expect(rbInspect((await r().ftInfo(indexName))!["attributes"])).toContain("WITHSUFFIXTRIE");
  });

  it("ft search sort by ascending and descending", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("txt");
      this.numericField("num", { sortable: true });
    });
    const index = await r().createIndex(indexName, schema, { prefix: "sort" });
    await index.add("doc1", { txt: "foo bar", num: 1 });
    await index.add("doc2", { txt: "foo baz", num: 2 });
    await index.add("doc3", { txt: "foo qux", num: 3 });
    await waitForIndex(indexName);

    const asc = await r().ftSearch(indexName, "foo", { sortBy: "num", asc: true, noContent: true });
    expect([...asc!].map((e) => e.id)).toEqual(["sort:doc1", "sort:doc2", "sort:doc3"]);

    const desc = await r().ftSearch(indexName, "foo", {
      sortBy: "num",
      asc: false,
      noContent: true,
    });
    expect([...desc!].map((e) => e.id)).toEqual(["sort:doc3", "sort:doc2", "sort:doc1"]);
  });

  it("ft search with scores returns numeric score", async () => {
    await r().ftCreate(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.textField("txt");
      }),
      { prefix: "sc" },
    );
    await r().hset("sc:1", "txt", "foo baz");
    await r().hset("sc:2", "txt", "foo bar");
    await waitForIndex(indexName);

    const res = await r().ftSearch(indexName, "foo ~bar", { withScores: true });
    expect(res!.total).toBe(2);
    for (const doc of res!.documents) {
      expect(Number(doc.score)).toBeGreaterThanOrEqual(0);
    }
  });

  it("ft search return field with alias", async () => {
    await r().ftCreate(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.textField("title");
      }),
      { prefix: "ret" },
    );
    await r().hset("ret:1", "title", "hello");
    await waitForIndex(indexName);

    const query = new Query("hello").returnField("title", { asField: "heading" });
    const queryString = query.toRedisArgs().shift() as string;
    const res = await r().ftSearch(indexName, queryString, {
      return: query.returnFields,
      decodeFields: query.returnFieldsDecode,
    });
    expect(res!.total).toBe(1);
    expect(res!.get(0)!.get("heading")).toBe("hello");
  });

  it("ft search return field decodes under alias", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("$.user.name", { as: "name" });
    });
    await r().ftCreate(indexName, schema, {
      definition: new IndexDefinition({ prefix: ["ret:"], indexType: IndexType.JSON }),
    });
    await r().jsonSet("ret:1", "$", { user: { name: "Ann" } });
    await waitForIndex(indexName);

    const query = new Query("*").returnField("$.user", { asField: "who" });
    const queryString = query.toRedisArgs().shift() as string;
    const res = await r().ftSearch(indexName, queryString, {
      return: query.returnFields,
      decodeFields: query.returnFieldsDecode,
    });
    expect(res!.total).toBe(1);
    expect(res!.get(0)!.get("who")).toEqual({ name: "Ann" });
  });

  it("index search limit fields restricts matching", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
      this.textField("body");
    });
    const index = await r().createIndex(indexName, schema, { prefix: "inf" });
    await index.add("doc1", { title: "alpha", body: "beta" });
    await waitForIndex(indexName);

    expect((await index.search(new Query("beta").limitFields("title")))!.total).toBe(0);
    expect((await index.search(new Query("beta").limitFields("body")))!.total).toBe(1);
  });

  it("index search limit ids accepts logical and full keys", async () => {
    const index = await r().createIndex(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.textField("title");
      }),
      { prefix: "doc" },
    );
    await index.add("1", { title: "hello" });
    await index.add("2", { title: "hello" });
    await waitForIndex(indexName);

    expect([...(await index.search(new Query("hello").limitIds("1")))!].map((e) => e.id)).toEqual([
      "1",
    ]);

    expect(
      [...(await index.search(new Query("hello").limitIds("doc:2")))!].map((e) => e.id),
    ).toEqual(["2"]);
  });

  it("ft search with params", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("name");
      this.numericField("age");
    });
    await r().ftCreate(indexName, schema, { prefix: "par" });
    await r().hset("par:1", "name", "alice", "age", 30);
    await r().hset("par:2", "name", "bob", "age", 25);
    await waitForIndex(indexName);

    const res = await r().ftSearch(indexName, "@age:[$min $max]", { params: { min: 26, max: 40 } });
    expect(res!.total).toBe(1);
    expect(res!.get(0)!.id).toBe("par:1");
  });

  it("ft explain", async () => {
    await r().ftCreate(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.textField("f1");
        this.textField("f2");
      }),
    );
    const plan = await r().ftExplain(indexName, "@f1:hello @f2:world");
    expect(plan).toBeTypeOf("string");
    expect(plan).not.toBeEmpty();
  });

  it("ft config set and get", async () => {
    expect(await r().ftConfigSet("TIMEOUT", "100")).toBe("OK");
    expect((await r().ftConfigGet("TIMEOUT"))!["TIMEOUT"]).toBe("100");
    expect((await r().ftConfigGet("*"))!["TIMEOUT"]).toBe("100");
  });

  it("ft config default dialect is two", async () => {
    expect(
      Object.hasOwn((await r().ftConfigGet("DEFAULT_DIALECT"))!, "DEFAULT_DIALECT"),
    ).toBeTruthy();
    expect(await r().ftConfigSet("DEFAULT_DIALECT", 2)).toBe("OK");
    expect((await r().ftConfigGet("DEFAULT_DIALECT"))!["DEFAULT_DIALECT"]).toBe("2");
  });

  it("ft search nil dialect falls back to default not server", async () => {
    const original = (await r().ftConfigGet("DEFAULT_DIALECT"))!["DEFAULT_DIALECT"];
    try {
      await r().ftConfigSet("DEFAULT_DIALECT", 1);

      const schema = Schema.build(function (this: SchemaDefinition) {
        this.vectorField("embedding", "flat", { type: "float32", dim: 2, distanceMetric: "l2" });
      });
      await r().createIndex(indexName, schema);
      await r().hset("doc1", { embedding: pack([0.1, 0.9], "f*") });
      await waitForIndex(indexName);

      const result = await r().ftSearch(indexName, "(*)=>[KNN 1 @embedding $q]", {
        params: { q: pack([0.1, 0.9], "f*") },
        dialect: null,
      });
      expect(result!.total).toBe(1);
    } finally {
      if (original) {
        await r().ftConfigSet("DEFAULT_DIALECT", original);
      }
    }
  });

  it("ft profile search", async () => {
    await r().ftCreate(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.textField("t");
      }),
      { prefix: "prof" },
    );
    await r().hset("prof:1", "t", "hello");
    await r().hset("prof:2", "t", "world");
    await waitForIndex(indexName);

    const reply = await r().ftProfile(indexName, "SEARCH", "QUERY", "hello|world");
    expect(reply).not.toBeNull();
  });

  it("ft aggregate reducers", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("parent");
      this.numericField("num");
    });
    await r().ftCreate(indexName, schema, { prefix: "red" });
    await r().hset("red:1", "parent", "redis", "num", 10);
    await r().hset("red:2", "parent", "redis", "num", 3);
    await r().hset("red:3", "parent", "redis", "num", 8);
    await waitForIndex(indexName);

    const req = new AggregateRequest("redis").groupBy(
      "@parent",
      Reducers.count().as("count"),
      Reducers.countDistinct("@num").as("distinct"),
      Reducers.sum("@num").as("sum"),
      Reducers.min("@num").as("min"),
      Reducers.max("@num").as("max"),
      Reducers.avg("@num").as("avg"),
      Reducers.tolist("@num").as("values"),
    );
    const row = (await r().ftAggregate(indexName, req))!.get(0)!;
    expect(row["parent"]).toBe("redis");
    expect(row["count"]).toBe("3");
    expect(row["distinct"]).toBe("3");
    expect(row["sum"]).toBe("21");
    expect(row["min"]).toBe("3");
    expect(row["max"]).toBe("10");
    expect(row["avg"]).toBe("7");
    expect(rbFArray(row["values"]).sort()).toEqual(["10", "3", "8"].sort());
  });

  it("ft aggregate collect", async () => {
    let original: string | null = null;
    try {
      await t.targetVersion("8.9", async () => {
        original = (
          (await r().config("get", "search-enable-unstable-features")) as Record<string, string>
        )["search-enable-unstable-features"];
        await r().config("set", "search-enable-unstable-features", "yes");

        const schema = Schema.build(function (this: SchemaDefinition) {
          this.tagField("color");
          this.textField("name", { sortable: true });
          this.numericField("sweetness", { sortable: true });
        });
        await r().ftCreate(indexName, schema, { prefix: "fruit" });
        await r().hset("fruit:1", "color", "red", "name", "apple", "sweetness", 4);
        await r().hset("fruit:2", "color", "red", "name", "strawberry", "sweetness", 3);
        await r().hset("fruit:3", "color", "red", "name", "cherry", "sweetness", 5);
        await r().hset("fruit:4", "color", "yellow", "name", "banana", "sweetness", 4);
        await waitForIndex(indexName);

        const req = new AggregateRequest("*")
          .load("@name", "@sweetness")
          .groupBy(
            "@color",
            Reducers.collect({
              fields: ["@name", "@sweetness"],
              sortBy: [new Desc("@sweetness")],
              limit: [0, 2],
            }).as("fruits"),
          )
          .sortBy("@color");

        const res = await r().ftAggregate(indexName, req);
        const byColor: Record<string, Record<string, string>[]> = Object.fromEntries(
          res!.rows.map((row) => [
            row["color"],
            rbFArray(row["fruits"]) as Record<string, string>[],
          ]),
        );

        const red = byColor["red"];
        expect(red.length).toBe(2);
        expect(
          red.every(
            (entry) => entry !== null && typeof entry === "object" && !Array.isArray(entry),
          ),
        ).toBeTruthy();
        expect(red.map((entry) => entry["name"])).toEqual(["cherry", "apple"]);
        expect(red.map((entry) => entry["sweetness"])).toEqual(["5", "4"]);

        const yellow = byColor["yellow"];
        expect(yellow).toEqual([{ name: "banana", sweetness: "4" }]);
      });
    } finally {
      if (original) {
        await r().config("set", "search-enable-unstable-features", original);
      }
    }
  });

  it("ft aggregate sort by directions and max", async () => {
    await r().ftCreate(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.textField("t1");
        this.textField("t2");
      }),
      { prefix: "agg" },
    );
    await r().hset("agg:1", "t1", "a", "t2", "b");
    await r().hset("agg:2", "t1", "b", "t2", "a");
    await waitForIndex(indexName);

    const req = new AggregateRequest("*").sortBy(new Asc("@t2"), new Desc("@t1"));
    const res = await r().ftAggregate(indexName, req);
    expect(res!.get(0)!).toEqual({ t2: "a", t1: "b" });
    expect(res!.get(1)!).toEqual({ t2: "b", t1: "a" });

    const capped = await r().ftAggregate(
      indexName,
      new AggregateRequest("*").sortBy("@t1", { max: 1 }),
    );
    expect(capped!.length).toBe(1);
  });

  it("ft aggregate add scores", () =>
    t.targetVersion("7.4", async () => {
      const schema = Schema.build(function (this: SchemaDefinition) {
        this.textField("name", { sortable: true, weight: 5.0 });
        this.numericField("age", { sortable: true });
      });
      await r().ftCreate(indexName, schema, { prefix: "as" });
      await r().hset("as:1", "name", "bar", "age", 25);
      await r().hset("as:2", "name", "foo", "age", 19);
      await waitForIndex(indexName);

      const res = await r().ftAggregate(indexName, new AggregateRequest("*").addScores());
      expect(res!.length).toBe(2);
      for (const row of res!.rows) {
        expect(Object.hasOwn(row, "__score")).toBeTruthy();
      }
    }));

  it("ft aggregate with cursor", async () => {
    await r().ftCreate(
      indexName,
      Schema.build(function (this: SchemaDefinition) {
        this.textField("t");
      }),
      { prefix: "cur" },
    );
    for (let i = 0; i < 3; i++) {
      await r().hset(`cur:${i}`, "t", "hello");
    }
    await waitForIndex(indexName);

    const res = await r().ftAggregate(
      indexName,
      new AggregateRequest("*", { withCursor: true, cursorCount: 2 }),
    );
    expect(res!.cursor).toBeGreaterThan(0);
    expect(res!.length).toBe(2);

    const nxt = await r().ftCursorRead(indexName, res!.cursor);
    expect(nxt).toBeInstanceOf(AggregateResult);
    expect(nxt!.cursor).toBe(0);

    const fresh = await r().ftAggregate(
      indexName,
      new AggregateRequest("*", { withCursor: true, cursorCount: 1 }),
    );
    expect(await r().ftCursorDel(indexName, fresh!.cursor)).toBe("OK");
  });

  it("hybrid basic", () =>
    t.targetVersion("8.4", async () => {
      await createHybridIndex();
      await addHybridData({ sets: 3 });

      const result = await r().ftHybridSearch(indexName, {
        query: hybridQuery({ search: "@color:{red}" }),
        paramsSubstitution: { vec: f32(1, 2, 7, 6) },
      });

      expect(result).toBeInstanceOf(HybridResult);
      expect(result!.total).toBe(10);
      expect(result!.length).toBe(10);
      expect(result!.warnings).toBeEmpty();
      for (const row of result!.rows) {
        expect(row["__key"]).not.toBeNull();
        expect(row["__score"]).not.toBeNull();
      }
    }));

  it("hybrid combine linear with limit", () =>
    t.targetVersion("8.4", async () => {
      await createHybridIndex();
      await addHybridData({ sets: 10 });

      const post = new HybridPostProcessingConfig().limit(0, 3);
      const result = await r().ftHybridSearch(indexName, {
        query: hybridQuery({ search: "@color:{red}" }),
        combineMethod: CombineResultsMethod.linear({ alpha: 0.5, beta: 0.5 }),
        postProcessing: post,
        paramsSubstitution: { vec: f32(1, 2, 7, 6) },
        timeout: 10,
      });
      expect(result!.length).toBe(3);
    }));

  it("hybrid combine rrf", () =>
    t.targetVersion("8.4", async () => {
      await createHybridIndex();
      await addHybridData({ sets: 5 });

      const result = await r().ftHybridSearch(indexName, {
        query: hybridQuery({ search: "@color:{red}" }),
        combineMethod: CombineResultsMethod.rrf({ window: 20, constant: 60 }),
        paramsSubstitution: { vec: f32(1, 2, 7, 6) },
      });
      expect(result!.length).toBeGreaterThan(0);
    }));

  it("hybrid post processing limit", () =>
    t.targetVersion("8.4", async () => {
      await createHybridIndex();
      await addHybridData({ sets: 10 });

      const post = new HybridPostProcessingConfig().limit(0, 4);
      const result = await r().ftHybridSearch(indexName, {
        query: hybridQuery({ search: "@color:{red}" }),
        postProcessing: post,
        paramsSubstitution: { vec: f32(1, 2, 7, 6) },
      });
      expect(result!.length).toBe(4);
    }));

  it("hybrid post processing load", () =>
    t.targetVersion("8.4", async () => {
      await createHybridIndex();
      await addHybridData({ sets: 5 });

      const post = new HybridPostProcessingConfig().load("@color", "@price", "@size").limit(0, 3);
      const result = await r().ftHybridSearch(indexName, {
        query: hybridQuery({ search: "@color:{red|green|black}" }),
        postProcessing: post,
        paramsSubstitution: { vec: f32(1, 2, 7, 6) },
      });
      expect(result!.length).toBeGreaterThan(0);
      expect(result!.get(0)!["color"]).not.toBeNull();
      expect(result!.get(0)!["price"]).not.toBeNull();
    }));

  it("hybrid post processing load apply sortby", () =>
    t.targetVersion("8.4", async () => {
      await createHybridIndex();
      await addHybridData({ sets: 1 });

      const post = new HybridPostProcessingConfig()
        .load("@color", "@price")
        .apply({ price_discount: "@price - (@price * 0.1)" })
        .sortBy(new SortbyField("@price_discount", { asc: false }))
        .limit(0, 5);
      const result = await r().ftHybridSearch(indexName, {
        query: hybridQuery({ search: "@color:{red|green}" }),
        postProcessing: post,
        paramsSubstitution: { vec: f32(1, 2, 7, 6) },
        timeout: 10,
      });
      expect(result!.length).toBeGreaterThan(0);
      expect(result!.get(0)!["price_discount"]).not.toBeNull();
    }));

  it("hybrid post processing groupby", () =>
    t.targetVersion("8.4", async () => {
      await createHybridIndex();
      await addHybridData({ sets: 10 });

      const post = new HybridPostProcessingConfig()
        .load("@color", "@price", "@size", "@item_type")
        .groupBy(
          ["@item_type"],
          Reducers.countDistinct("@color").as("colors"),
          Reducers.min("@size").as("min_size"),
        );
      const result = await r().ftHybridSearch(indexName, {
        query: hybridQuery({ search: "@color:{red|green}" }),
        postProcessing: post,
        paramsSubstitution: { vec: f32(1, 2, 7, 6) },
      });
      expect(result!.length).toBeGreaterThan(0);
      expect(result!.get(0)!["item_type"]).not.toBeNull();
      expect(result!.get(0)!["colors"]).not.toBeNull();
    }));

  it("hybrid vsim knn", () =>
    t.targetVersion("8.4", async () => {
      await createHybridIndex();
      await addHybridData({ sets: 10 });

      const vsim = new HybridVsimQuery({ vectorFieldName: "@embedding", vectorData: "$vec" });
      vsim.vsimMethodParams(VectorSearchMethods.KNN, { K: 3 });
      const query = new HybridQuery(new HybridSearchQuery("@color:{none}"), vsim);

      const result = await r().ftHybridSearch(indexName, {
        query: query,
        paramsSubstitution: { vec: f32(1, 2, 2, 3) },
        timeout: 10,
      });
      expect(result!.length).toBe(3);
    }));

  it("hybrid vsim range", () =>
    t.targetVersion("8.4", async () => {
      await createHybridIndex();
      await addHybridData({ sets: 10 });

      const vsim = new HybridVsimQuery({ vectorFieldName: "@embedding", vectorData: "$vec" });
      vsim.vsimMethodParams(VectorSearchMethods.RANGE, { RADIUS: 2 });
      const query = new HybridQuery(new HybridSearchQuery("@color:{none}"), vsim);

      const post = new HybridPostProcessingConfig().limit(0, 3);
      const result = await r().ftHybridSearch(indexName, {
        query: query,
        postProcessing: post,
        paramsSubstitution: { vec: f32(1, 2, 7, 6) },
        timeout: 10,
      });
      expect(result!.length).toBeGreaterThanOrEqual(0);
    }));

  it("hybrid vsim filter", () =>
    t.targetVersion("8.4", async () => {
      await createHybridIndex();
      await addHybridData({ sets: 5 });

      const vsim = new HybridVsimQuery({ vectorFieldName: "@embedding", vectorData: "$vec" });
      vsim.filter(new HybridFilter("@price:[15 16]"));
      const query = new HybridQuery(new HybridSearchQuery("@color:{none}"), vsim);

      const post = new HybridPostProcessingConfig().load("@price");
      const result = await r().ftHybridSearch(indexName, {
        query: query,
        postProcessing: post,
        paramsSubstitution: { vec: f32(1, 2, 2, 3) },
        timeout: 10,
      });
      expect(result!.length).toBeGreaterThan(0);
      for (const row of result!.rows) {
        expect(["15", "16"]).toContainEqual(row["price"]);
      }
    }));

  it("hybrid search scorer", () =>
    t.targetVersion("8.4", async () => {
      await createHybridIndex();
      await addHybridData({ sets: 5 });

      const search = new HybridSearchQuery("shoes").scorer("TFIDF");
      const vsim = new HybridVsimQuery({ vectorFieldName: "@embedding", vectorData: "$vec" });
      const result = await r().ftHybridSearch(indexName, {
        query: new HybridQuery(search, vsim),
        paramsSubstitution: { vec: f32(1, 2, 7, 6) },
        timeout: 10,
      });
      expect(result!.length).toBeGreaterThan(0);
    }));

  it("hybrid search score alias", () =>
    t.targetVersion("8.4", async () => {
      await createHybridIndex();
      await addHybridData({ sets: 5 });

      const search = new HybridSearchQuery("shoes").yieldScoreAs("search_score");
      const vsim = new HybridVsimQuery({ vectorFieldName: "@embedding", vectorData: "$vec" });
      const post = new HybridPostProcessingConfig().load("@__key", "@search_score");
      const result = await r().ftHybridSearch(indexName, {
        query: new HybridQuery(search, vsim),
        postProcessing: post,
        paramsSubstitution: { vec: f32(1, 2, 7, 6) },
        timeout: 10,
      });
      expect(result!.length).toBeGreaterThan(0);

      expect([...result!].some((row) => row["search_score"] != null)).toBeTruthy();
    }));

  it("hybrid vsim score alias", () =>
    t.targetVersion("8.4", async () => {
      await createHybridIndex();
      await addHybridData({ sets: 5 });

      const vsim = new HybridVsimQuery({ vectorFieldName: "@embedding", vectorData: "$vec" });
      vsim.yieldScoreAs("vsim_score");
      const post = new HybridPostProcessingConfig().load("@__key", "@vsim_score");
      const result = await r().ftHybridSearch(indexName, {
        query: new HybridQuery(new HybridSearchQuery("@color:{none}"), vsim),
        postProcessing: post,
        paramsSubstitution: { vec: f32(1, 2, 7, 6) },
        timeout: 10,
      });
      expect(result!.length).toBeGreaterThan(0);
      expect([...result!].some((row) => row["vsim_score"] != null)).toBeTruthy();
    }));

  it("hybrid with timeout", () =>
    t.targetVersion("8.4", async () => {
      await createHybridIndex();
      await addHybridData({ sets: 3 });
      const result = await r().ftHybridSearch(indexName, {
        query: hybridQuery({ search: "@color:{red}" }),
        paramsSubstitution: { vec: f32(1, 2, 7, 6) },
        timeout: 5000,
      });
      expect(result!.total).not.toBeNull();
    }));

  it("hybrid with cursor", async () => {
    if ((await t.version()).greaterThanOrEqual("8.11")) {
      t.skip!("FT.HYBRID WITHCURSOR is only exposed on Redis 8.4 through 8.10");
    }

    await t.targetVersion("8.4", async () => {
      await createHybridIndex();
      await addHybridData({ sets: 10 });

      const result = await r().ftHybridSearch(indexName, {
        query: hybridQuery({ search: "@color:{red|green}" }),
        cursor: new HybridCursorQuery({ count: 5, maxIdle: 100 }),
        paramsSubstitution: { vec: f32(1, 2, 7, 6) },
        timeout: 10,
      });

      expect(result!.isCursor()).toBeTruthy();
      expect(result!.searchCursor).toBeGreaterThan(0);
      expect(result!.vsimCursor).toBeGreaterThan(0);
    });
  });

  it("index hybrid search", () =>
    t.targetVersion("8.4", async () => {
      const schema = Schema.build(function (this: SchemaDefinition) {
        this.textField("description");
        this.tagField("color");
        this.vectorField("embedding", "FLAT", { type: "FLOAT32", dim: 4, distanceMetric: "L2" });
      });
      const index = await r().createIndex(indexName, schema, {
        definition: new IndexDefinition({ prefix: ["item:"] }),
      });
      for (const [i, [vec, description]] of HYBRID_ITEMS.entries()) {
        await r().hset(
          `item:${i}`,
          "description",
          description,
          "embedding",
          f32(vec),
          "color",
          description.split(" ")[0],
        );
      }
      await waitForIndex(indexName);

      const result = await index.hybridSearch({
        query: hybridQuery({ search: "@color:{red}" }),
        paramsSubstitution: { vec: f32(1, 2, 7, 6) },
      });
      expect(result).toBeInstanceOf(HybridResult);
      expect(result!.length).toBeGreaterThan(0);
    }));

  it("svs vamana basic knn", () =>
    t.targetVersion("8.1", async () => {
      const result = await svsKnn({
        attrs: { type: "FLOAT32", dim: 4, distanceMetric: "L2" },
        vectors: [
          [1.0, 2.0, 3.0, 4.0],
          [2.0, 3.0, 4.0, 5.0],
          [3.0, 4.0, 5.0, 6.0],
          [4.0, 5.0, 6.0, 7.0],
          [5.0, 6.0, 7.0, 8.0],
        ],
        k: 3,
      });
      expect(result!.total).toBe(3);
      expect(result!.get(0)!.id).toBe("svs:0");
    }));

  it("svs vamana distance metrics", () =>
    t.targetVersion("8.1", async () => {
      for (const metric of ["L2", "IP", "COSINE"]) {
        const result = await svsKnn({
          attrs: { type: "FLOAT32", dim: 3, distanceMetric: metric },
          vectors: [
            [1.0, 0.0, 0.0],
            [2.0, 0.0, 0.0],
            [0.0, 1.0, 0.0],
            [5.0, 0.0, 0.0],
          ],
          k: 3,
        });
        expect(result!.total, `metric ${metric}`).toBe(3);
        expect(
          [...result!].map((e) => e.id),
          `metric ${metric}`,
        ).toContain("svs:0");
      }
    }));

  it("svs vamana build parameters", () =>
    t.targetVersion("8.1", async () => {
      const result = await svsKnn({
        attrs: {
          type: "FLOAT32",
          dim: 4,
          distanceMetric: "L2",
          constructionWindowSize: 200,
          graphMaxDegree: 64,
          searchWindowSize: 40,
          epsilon: 0.01,
        },
        vectors: [
          [1.0, 2.0, 3.0, 4.0],
          [2.0, 3.0, 4.0, 5.0],
          [3.0, 4.0, 5.0, 6.0],
          [4.0, 5.0, 6.0, 7.0],
          [5.0, 6.0, 7.0, 8.0],
        ],
        k: 3,
      });
      expect(result!.total).toBe(3);
      expect(result!.get(0)!.id).toBe("svs:0");
    }));

  it("svs vamana lvq8 compression", () =>
    t.targetVersion("8.1", async () => {
      const vectors = Array.from({ length: 20 }, (_, i) =>
        Array.from({ length: 8 }, (_, j) => Number(i + j)),
      );
      const result = await svsKnn({
        attrs: {
          type: "FLOAT32",
          dim: 8,
          distanceMetric: "L2",
          compression: "LVQ8",
          trainingThreshold: 1024,
        },
        vectors: vectors,
        k: 5,
      });
      expect(result!.total).toBe(5);
      expect(result!.get(0)!.id).toBe("svs:0");
    }));

  it("svs vamana search window size", () =>
    t.targetVersion("8.1", async () => {
      const vectors = Array.from({ length: 30 }, (_, i) =>
        Array.from({ length: 6 }, (_, j) => Number(i + j)),
      );
      const result = await svsKnn({
        attrs: { type: "FLOAT32", dim: 6, distanceMetric: "L2", searchWindowSize: 20 },
        vectors: vectors,
        k: 8,
      });
      expect(result!.total).toBe(8);
      expect(result!.get(0)!.id).toBe("svs:0");
    }));

  it("hnsw sq8 compression", () =>
    t.targetVersion("8.12", async () => {
      const schema = Schema.build(function (this: SchemaDefinition) {
        this.vectorField("v", "HNSW", {
          type: "FLOAT32",
          dim: 4,
          distanceMetric: "L2",
          compression: "SQ8",
          trainingThreshold: 4096,
        });
      });
      await r().createIndex(indexName, schema, { prefix: "sq8" });

      const attr = infoAttribute(await r().ftInfo(indexName), "v");
      expect(attr["compression"]).toBe("SQ8");
      expect(Number(attr["training_threshold"])).toBe(4096);

      await r().hset("sq8:a", "v", f32(1.0, 2.0, 3.0, 4.0));
      await r().hset("sq8:b", "v", f32(9.0, 9.0, 9.0, 9.0));
      await waitForIndex(indexName);
      const result = await r().ftSearch(indexName, "*=>[KNN 1 @v $vec]", {
        params: { vec: f32(1.0, 2.0, 3.0, 4.0) },
        dialect: 2,
      });
      expect(result!.get(0)!.id).toBe("sq8:a");
    }));

  it("hnsw sq8 default and zero training threshold", () =>
    t.targetVersion("8.12", async () => {
      let schema = Schema.build(function (this: SchemaDefinition) {
        this.vectorField("v", "HNSW", {
          type: "FLOAT16",
          dim: 4,
          distanceMetric: "L2",
          compression: "SQ8",
        });
      });
      await r().createIndex(indexName, schema, { prefix: "sq8d" });
      expect(Number(infoAttribute(await r().ftInfo(indexName), "v")["training_threshold"])).toBe(
        10_240,
      );

      schema = Schema.build(function (this: SchemaDefinition) {
        this.vectorField("v", "HNSW", {
          type: "FLOAT32",
          dim: 4,
          distanceMetric: "L2",
          compression: "SQ8",
          trainingThreshold: 0,
        });
      });
      await r().createIndex(`${indexName}_zero`, schema, { prefix: "sq8z" });
      expect(
        Number(infoAttribute(await r().ftInfo(`${indexName}_zero`), "v")["training_threshold"]),
      ).toBe(0);

      await r().createIndex(
        `${indexName}_plain`,
        Schema.build(function (this: SchemaDefinition) {
          this.vectorField("v", "HNSW", { type: "FLOAT32", dim: 4, distanceMetric: "L2" });
        }),
        { prefix: "sq8p" },
      );
      const attr = infoAttribute(await r().ftInfo(`${indexName}_plain`), "v");
      expect(Object.hasOwn(attr, "compression")).toBeFalsy();
      expect(Object.hasOwn(attr, "training_threshold")).toBeFalsy();
    }));

  it("hnsw sq8 alter schema add", () =>
    t.targetVersion("8.12", async () => {
      await r().createIndex(
        indexName,
        Schema.build(function (this: SchemaDefinition) {
          this.textField("title");
        }),
        { prefix: "sq8alter" },
      );
      const field = new VectorField("v", "HNSW", {
        type: "FLOAT32",
        dim: 4,
        distanceMetric: "L2",
        compression: "SQ8",
        trainingThreshold: 2048,
      });
      expect(await r().ftAlter(indexName, field)).toBe("OK");

      const attr = infoAttribute(await r().ftInfo(indexName), "v");
      expect(attr["compression"]).toBe("SQ8");
      expect(Number(attr["training_threshold"])).toBe(2048);
    }));

  it("hnsw sq8 server side validation", () =>
    t.targetVersion("8.12", async () => {
      for (const [attrs, message] of [
        [
          { type: "FLOAT64", dim: 4, distanceMetric: "L2", compression: "SQ8" },
          /COMPRESSION is only supported for FLOAT32 and FLOAT16/,
        ],
        [
          { type: "FLOAT32", dim: 4, distanceMetric: "L2", trainingThreshold: 100 },
          /TRAINING_THRESHOLD is irrelevant when compression was not requested/,
        ],
        [
          {
            type: "FLOAT32",
            dim: 4,
            distanceMetric: "L2",
            compression: "SQ8",
            trainingThreshold: 102_401,
          },
          /TRAINING_THRESHOLD cannot exceed 102400/,
        ],
      ] as [Record<string, unknown>, RegExp][]) {
        const schema = Schema.build(function (this: SchemaDefinition) {
          this.vectorField("v", "HNSW", attrs);
        });
        const error = await assertRaises(CommandError, async () => {
          await r().createIndex(indexName, schema);
        });
        expect(error.message).toMatch(message);
      }
    }));
}
