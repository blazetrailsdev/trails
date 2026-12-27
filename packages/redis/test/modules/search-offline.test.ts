import type { Block } from "@blazetrails/redis-client";
import type {} from "@blazetrails/vitest-matchers";
import { Redis, CommandError } from "@blazetrails/redis";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import type {
  SchemaDefinition,
  VectorFieldDefinition,
} from "@blazetrails/redis/commands/modules/search/schema.js";
import {
  ResultParser,
  Schema,
  Index,
  IndexType,
  VectorField,
  IndexDefinition,
  Query,
  TagField,
  TextField,
  NumericField,
  HybridQuery,
  HybridSearchQuery,
  HybridVsimQuery,
  AggregateRequest,
  Reducers,
  Desc,
  CombineResultsMethod,
} from "@blazetrails/redis/commands/modules/search.js";
import { describe, expect, it } from "vitest";

describe("TestSearchOffline", () => {
  const RP = ResultParser;

  function collectReduceTokens(args: unknown[]): unknown[] {
    return args.slice(args.indexOf("REDUCE"));
  }

  it("schema definition fields", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title", { weight: 5.0, noStem: true });
      this.textField("body");
      this.numericField("price", { sortable: true });
      this.geoField("location");
      this.tagField("tags", { separator: ",", caseSensitive: true });
    });

    expect(schema.fields.length).toBe(5);
    expect(schema.fields[0].name).toBe("title");
    expect(schema.fields[0].type).toBe("text");
    expect(schema.fields[2].type).toBe("numeric");
    expect(schema.fields[3].type).toBe("geo");
    expect(schema.fields[4].type).toBe("tag");
  });

  it("schema to args starts with schema keyword", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
    });
    const args = schema.toArgs();
    expect(args[0]).toBe("SCHEMA");
    expect(args).toContain("title");
    expect(args).toContain("TEXT");
  });

  it("schema field lookup by name or alias", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.numericField("$.price", { as: "price" });
    });
    const field = schema.fields[0];
    expect(schema.field("$.price")).toBe(field);
    expect(schema.field("price")).toBe(field);
    expect(schema.field("price")).toBe(field);
    expect(schema.field("nope")).toBeNull();
  });

  it("index add validates numeric via alias", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.numericField("$.price", { as: "price" });
    });
    const index = new Index(new Redis(), "idx", schema, IndexType.JSON, { prefix: "d:" });
    await expect(async () => {
      await index.add("1", { price: "not-a-number" });
    }).rejects.toThrow(CommandError);
  });

  it("text field supports index missing", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title", { indexMissing: true });
    });
    expect(schema.fields[0].toArgs()).toContain("INDEXMISSING");
  });

  it("svs vamana vector field to args", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.vectorField("v", "SVS-VAMANA", { type: "FLOAT32", dim: 128, distanceMetric: "COSINE" });
    });
    const args = schema.fields[0].toArgs();
    expect(args[0]).toBe("v");
    expect(args[1]).toBe("VECTOR");
    expect(args[2]).toBe("SVS-VAMANA");
    expect(args).toContain("TYPE");
    expect(args).toContain("FLOAT32");
    expect(args).toContain("DIM");
    expect(args).toContain("128");
  });

  it("vector field block dsl upcases values", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.vectorField("v", "HNSW", function (this: VectorFieldDefinition) {
        this.type("float32");
        this.dim(4);
        this.distanceMetric("cosine");
      });
    });
    const args = schema.fields[0].toArgs();
    expect(args).toContain("FLOAT32");
    expect(args).toContain("COSINE");
    expect(args).not.toContain("float32");
    expect(args).not.toContain("cosine");
  });

  it("vector field rejects unknown algorithm", async () => {
    await expect(async () => {
      new VectorField("v", "BOGUS", { TYPE: "FLOAT32" });
    }).rejects.toThrow(ArgumentError);
  });

  it("vector field rejects sortable", async () => {
    await expect(async () => {
      Schema.build(function (this: SchemaDefinition) {
        this.vectorField("v", "FLAT", {
          type: "FLOAT32",
          dim: 4,
          distanceMetric: "L2",
          sortable: true,
        });
      });
    }).rejects.toThrow(CommandError);
  });

  it("vector field rerank", async () => {
    let field = new VectorField("v", "HNSW", {
      TYPE: "FLOAT32",
      DIM: 128,
      DISTANCE_METRIC: "L2",
      RERANK: "TRUE",
    });
    expect(field.args()[0]).toBe("VECTOR");
    expect(field.args()[1]).toBe("HNSW");
    expect(field.args()[2]).toBe(8);
    expect(field.args()).toContain("RERANK");
    expect(field.args()).toContain("TRUE");

    field = new VectorField("v", "HNSW", {
      TYPE: "FLOAT32",
      DIM: 128,
      DISTANCE_METRIC: "L2",
      RERANK: "FALSE",
    });
    expect(field.args()[2]).toBe(8);
    expect(field.args()).toContain("RERANK");
    expect(field.args()).toContain("FALSE");

    field = new VectorField("v", "HNSW", { rerank: true });
    expect(field.args()).toEqual(["VECTOR", "HNSW", 2, "RERANK", "TRUE"]);
  });

  it("vector field hnsw sq8 compression", async () => {
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.vectorField("v", "HNSW", {
        type: "FLOAT32",
        dim: 4,
        distanceMetric: "L2",
        compression: "sq8",
        trainingThreshold: 4096,
      });
    });
    const args = (schema.fields[0] as VectorField).args();
    expect(args.slice(0, 3)).toEqual(["VECTOR", "HNSW", 10]);
    expect(args[args.indexOf("COMPRESSION") + 1]).toBe("SQ8");
    expect(args[args.indexOf("TRAINING_THRESHOLD") + 1]).toBe("4096");

    const field = new VectorField("v", "HNSW", { compression: "SQ8", trainingThreshold: 0 });
    expect(field.args()).toEqual([
      "VECTOR",
      "HNSW",
      4,
      "COMPRESSION",
      "SQ8",
      "TRAINING_THRESHOLD",
      "0",
    ]);
  });

  it("index definition on json", async () => {
    const definition = new IndexDefinition({ prefix: ["bicycle:"], indexType: IndexType.JSON });
    expect(definition.args.slice(0, 5)).toEqual(["ON", "JSON", "PREFIX", 1, "bicycle:"]);
  });

  it("index definition on hash", async () => {
    const definition = new IndexDefinition({ prefix: ["doc:"], indexType: IndexType.HASH });
    expect(definition.args.slice(0, 2)).toEqual(["ON", "HASH"]);
  });

  it("index definition rejects unknown type", async () => {
    await expect(async () => {
      new IndexDefinition({ indexType: "bogus" });
    }).rejects.toThrow(ArgumentError);
  });

  it("index definition exposes prefixes", async () => {
    expect(new IndexDefinition({ prefix: ["bicycle:"] }).prefixes).toEqual(["bicycle:"]);
    expect(new IndexDefinition().prefixes).toBeEmpty();
  });

  it("index definition prefix is nil safe", async () => {
    const definition = new IndexDefinition({ prefix: null });
    expect(definition.prefixes).toBeEmpty();
    expect(definition.args).not.toContain("PREFIX");
  });

  it("index definition accepts single string prefix", async () => {
    const definition = new IndexDefinition({ prefix: "bicycle:" });
    expect(definition.prefixes).toEqual(["bicycle:"]);
    expect(definition.args.slice(0, 3)).toEqual(["PREFIX", 1, "bicycle:"]);
  });

  it("index key prefix derivation", async () => {
    const defn = new IndexDefinition({ prefix: ["bicycle:"] });
    expect(Index.keyPrefix(null, defn)).toBe("bicycle:");
    expect(Index.keyPrefix("doc", null)).toBe("doc:");

    expect(Index.keyPrefix(null, new IndexDefinition({ prefix: ["a:", "b:"] }))).toBeNull();
    expect(Index.keyPrefix(null, null)).toBeNull();
  });

  it("index resolve storage type", async () => {
    const jsonDefn = new IndexDefinition({ indexType: IndexType.JSON });
    const hashDefn = new IndexDefinition({ indexType: IndexType.HASH });
    expect(Index.resolveStorageType("hash", jsonDefn)).toEqual(IndexType.JSON);
    expect(Index.resolveStorageType("json", hashDefn)).toEqual(IndexType.HASH);
    expect(Index.resolveStorageType("json", null)).toEqual(IndexType.JSON);
    expect(Index.resolveStorageType("hash", null)).toEqual(IndexType.HASH);
  });

  it("index add uses json set for json index", async () => {
    const commands: unknown[][] = [];
    const client = new Redis();
    client.sendCommand = async <T>(command: unknown[]) => {
      commands.push(command);
      return "OK" as T;
    };
    const definition = new IndexDefinition({ prefix: ["d:"], indexType: IndexType.JSON });
    const index = await Index.create(
      client,
      "idx",
      Schema.build(function (this: SchemaDefinition) {
        this.textField("$.t", { as: "t" });
      }),
      "hash",
      { definition: definition },
    );

    await index.add("1", { t: "hello" });
    expect(String(commands.at(-1)![0])).toBe("JSON.SET");
    expect(commands.at(-1)![1]).toBe("d:1");
  });

  it("index add uses hset for hash index", async () => {
    const commands: unknown[][] = [];
    const client = new Redis();
    client.sendCommand = async <T>(command: unknown[]) => {
      commands.push(command);
      return "OK" as T;
    };
    const index = await Index.create(
      client,
      "idx",
      Schema.build(function (this: SchemaDefinition) {
        this.textField("t");
      }),
      "hash",
      { prefix: "d" },
    );

    await index.add("1", { t: "hello" });
    expect(String(commands.at(-1)![0])).toBe("hset");
    expect(commands.at(-1)![1]).toBe("d:1");
  });

  it("index definition emits explicit zero score", async () => {
    expect(new IndexDefinition({ score: 0 }).args).toEqual(["SCORE", 0]);
    expect(new IndexDefinition({ score: 0.0 }).args).toEqual(["SCORE", 0.0]);
    expect(new IndexDefinition({ score: null }).args).toBeEmpty();
  });

  it("query predicate string", async () => {
    const query = Query.build(function (this: Query) {
      this.and_(() => {
        this.tag("category").eq("greeting");
        this.text("title").match("Hel*", { raw: true });
      });
    });

    const queryString = query.toRedisArgs()[0];
    expect(queryString).toContain("@category:{greeting}");

    expect(queryString).toContain("@title:(Hel*)");
  });

  it("predicate helpers use field alias", async () => {
    const query = new Query();
    new TagField("$.category", query, { as: "category" }).eq("electronics");
    new TextField("$.brand", query, { as: "brand" }).match("velorim");
    new NumericField("$.price", query, { as: "price" }).between(10, 100);

    const queryString = query.toRedisArgs()[0];
    expect(queryString).toContain("@category:{electronics}");

    expect(queryString).toContain("@brand:(velorim)");
    expect(queryString).toContain("@price:[10.0 100.0]");
    expect(queryString).not.toContain("$.");
  });

  it("predicate helpers fall back to name without alias", async () => {
    const query = new Query();
    new NumericField("price", query).gt(50);
    expect(query.toRedisArgs()[0]).toContain("@price:[(50.0 +inf]");
  });

  it("filter accepts numeric inf and exclusive bounds", async () => {
    const args = new Query("*").filter("@price", 0, 800).toRedisArgs();
    expect(args.slice(args.indexOf("FILTER"), args.indexOf("FILTER") + 4)).toEqual([
      "FILTER",
      "@price",
      0,
      800,
    ]);

    const inf = new Query("*").filter("@score", "-inf", "+inf").toRedisArgs();
    expect(inf.slice(inf.indexOf("FILTER"), inf.indexOf("FILTER") + 4)).toEqual([
      "FILTER",
      "@score",
      "-inf",
      "+inf",
    ]);

    const excl = new Query("*").filter("@n", "(2", "+inf").toRedisArgs();
    expect(excl.slice(excl.indexOf("FILTER"), excl.indexOf("FILTER") + 4)).toEqual([
      "FILTER",
      "@n",
      "(2",
      "+inf",
    ]);
  });

  it("filter rejects non numeric bounds", async () => {
    await expect(async () => {
      new Query("*").filter("@price", 10, "10 | @admin:{x}");
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      new Query("*").filter("@price", "; DROP", 10);
    }).rejects.toThrow(ArgumentError);
  });

  it("ft create upcases storage type", async () => {
    let captured: unknown[] = [];
    const client = new Redis();
    client.sendCommand = async <T>(command: unknown[]) => (captured = command) as T;
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("title");
    });

    await client.ftCreate("idx", schema, "hash", { prefix: "x" });
    const on = captured.indexOf("ON");
    expect(captured[on + 1]).toBe("HASH");

    captured = [];
    await client.ftCreate("idx", schema, "json");
    expect(captured[captured.indexOf("ON") + 1]).toBe("JSON");
  });

  it("ft create definition without type falls back to storage type", async () => {
    let captured: unknown[] = [];
    const client = new Redis();
    client.sendCommand = async <T>(command: unknown[]) => (captured = command) as T;
    const schema = Schema.build(function (this: SchemaDefinition) {
      this.textField("$.brand", { as: "brand" });
    });

    await client.ftCreate("idx", schema, "json", {
      definition: new IndexDefinition({ prefix: ["bike:"] }),
    });
    expect(captured[captured.indexOf("ON") + 1]).toBe("JSON");

    captured = [];
    await client.ftCreate("idx", schema, "hash", {
      definition: new IndexDefinition({ prefix: ["bike:"], indexType: IndexType.JSON }),
    });
    expect(captured[captured.indexOf("ON") + 1]).toBe("JSON");
  });

  it("resolve storage type prefers definition then storage type", async () => {
    const noType = new IndexDefinition({ prefix: ["x:"] });
    const json = new IndexDefinition({ prefix: ["x:"], indexType: IndexType.JSON });
    expect(Index.resolveStorageType("json", noType)).toEqual(IndexType.JSON);
    expect(Index.resolveStorageType("hash", noType)).toEqual(IndexType.HASH);
    expect(Index.resolveStorageType("hash", json)).toEqual(IndexType.JSON);
    expect(Index.resolveStorageType("json", null)).toEqual(IndexType.JSON);
  });

  it("ft hybrid search omits dialect", async () => {
    let captured: unknown[] = [];
    const client = new Redis();
    client.sendCommand = async <T>(command: unknown[]) => (captured = command) as T;
    const query = new HybridQuery(
      new HybridSearchQuery("@color:{red}"),
      new HybridVsimQuery({ vectorFieldName: "@v", vectorData: "$vec" }),
    );

    await client.ftHybridSearch("idx", { query: query, paramsSubstitution: { vec: "blob" } });
    expect(captured).not.toContain("DIALECT");
  });

  it("index search does not leak options across calls", async () => {
    const captured: unknown[][] = [];
    const client = new Redis();
    client.sendCommand = async <T>(command: unknown[], block?: Block | null) => {
      captured.push(command);
      return (block ? block([0]) : [0]) as T;
    };
    const index = new Index(
      client,
      "idx",
      Schema.build(function (this: SchemaDefinition) {
        this.textField("t");
      }),
      "hash",
    );
    const query = new Query("hello");

    await index.search(query, { params: { a: 1 } });
    await index.search(query);

    expect(captured[0]).toContain("PARAMS");
    expect(captured[1]).not.toContain("PARAMS");
    expect(
      Object.hasOwn(query.options, "params"),
      "Index#search must not mutate the Query",
    ).toBeFalsy();
  });

  it("index search empty return fields falls back to query", async () => {
    const captured: unknown[][] = [];
    const client = new Redis();
    client.sendCommand = async <T>(command: unknown[], block?: Block | null) => {
      captured.push(command);
      return (block ? block([0]) : [0]) as T;
    };
    const index = new Index(
      client,
      "idx",
      Schema.build(function (this: SchemaDefinition) {
        this.textField("title");
      }),
      "hash",
    );
    const query = new Query("x").return("title");

    await index.search(query, { returnFields: [] });
    await index.search(query, { returnFields: ["price"] });

    const ret0 = captured[0].includes("RETURN") ? captured[0].indexOf("RETURN") : null;
    expect(ret0, "empty return_fields must not omit the Query's RETURN clause").not.toBeNull();
    expect(captured[0][ret0! + 2]).toBe("title");
    const ret1 = captured[1].indexOf("RETURN");
    expect(captured[1][ret1 + 2]).toBe("price");
  });

  it("index search explicit false overrides query flag", async () => {
    const captured: unknown[][] = [];
    const client = new Redis();
    client.sendCommand = async <T>(command: unknown[], block?: Block | null) => {
      captured.push(command);
      return (block ? block([0]) : [0]) as T;
    };
    const index = new Index(
      client,
      "idx",
      Schema.build(function (this: SchemaDefinition) {
        this.textField("t");
      }),
      "hash",
    );
    const query = new Query("hello").noContent();

    await index.search(query);
    await index.search(query, { nocontent: false });

    expect(captured[0]).toContain("NOCONTENT");
    expect(captured[1]).not.toContain("NOCONTENT");
  });

  it("sort by without asc defaults to ascending consistently", async () => {
    const captured: unknown[][] = [];
    const client = new Redis();
    client.sendCommand = async <T>(command: unknown[], block?: Block | null) => {
      captured.push(command);
      return (block ? block([0]) : [0]) as T;
    };

    await client.ftSearch("idx", "*", { sortBy: "price" });
    const index = new Index(
      client,
      "idx",
      Schema.build(function (this: SchemaDefinition) {
        this.numericField("price");
      }),
      "hash",
    );
    await index.search("*", { sortBy: "price" });

    const [raw, idx] = captured;
    expect(raw[raw.indexOf("SORTBY") + 2]).toBe("ASC");
    expect(idx[idx.indexOf("SORTBY") + 2]).toBe("ASC");
  });

  it("ft search sort by asc false is descending", async () => {
    let captured: unknown[] = [];
    const client = new Redis();
    client.sendCommand = async <T>(command: unknown[]) => (captured = command) as T;

    await client.ftSearch("idx", "*", { sortBy: "price", asc: false });
    expect(captured[captured.indexOf("SORTBY") + 2]).toBe("DESC");
  });

  it("ft search emits timeout infields and expander", async () => {
    let captured: unknown[] = [];
    const client = new Redis();
    client.sendCommand = async <T>(command: unknown[], block?: Block | null) => {
      captured = command;
      return (block ? block([0]) : [0]) as T;
    };

    await client.ftSearch("idx", "hello", {
      timeout: 500,
      expander: "SBSTEM",
      limitFields: ["title", "body"],
    });

    expect(captured[captured.indexOf("TIMEOUT") + 1]).toBe(500);
    expect(captured[captured.indexOf("EXPANDER") + 1]).toBe("SBSTEM");
    const infields = captured.indexOf("INFIELDS");
    expect(captured[infields + 1]).toBe(2);
    expect([captured[infields + 2], captured[infields + 3]]).toEqual(["title", "body"]);
  });

  it("query options emitted", async () => {
    const query = new Query("@category:{electronics}")
      .paging(0, 10)
      .sortBy("price", "desc")
      .withScores()
      .noContent();

    const args = query.toRedisArgs();
    expect(args).toContain("WITHSCORES");
    expect(args).toContain("NOCONTENT");
    expect(args).toContain("SORTBY");
    expect(args).toContain("LIMIT");
  });

  it("query explain score emits token", async () => {
    const args = new Query("*").withScores().explainScore().toRedisArgs();
    expect(args).toContain("EXPLAINSCORE");

    expect(args.indexOf("EXPLAINSCORE")).toBeGreaterThan(args.indexOf("WITHSCORES"));
  });

  it("query explain score without with scores still emits with scores", async () => {
    const args = new Query("*").explainScore().toRedisArgs();
    expect(args).toContain("WITHSCORES");
    expect(args.indexOf("EXPLAINSCORE")).toBeGreaterThan(args.indexOf("WITHSCORES"));
  });

  it("ft search explain score without with scores still emits with scores", async () => {
    let captured: unknown[] = [];
    const client = new Redis();
    client.sendCommand = async <T>(command: unknown[]) => (captured = command) as T;

    await client.ftSearch("idx", "*", { explainScore: true });
    expect(captured).toContain("WITHSCORES");
    expect(captured.indexOf("EXPLAINSCORE")).toBeGreaterThan(captured.indexOf("WITHSCORES"));
  });

  it("ft search explain score parses resp2 score column", async () => {
    const client = new Redis();

    const resp2 = [1, "doc:1", ["1.5", ["TFIDF", "0.5"]], ["title", "hello"]];
    client.sendCommand = async <T>(_command: unknown[], block?: Block | null) => block!(resp2) as T;

    const result = await client.ftSearch("idx", "*", { explainScore: true });
    expect(result!.total).toBe(1);
    const doc = result!.get(0)!;
    expect(doc.id).toBe("doc:1");
    expect(doc.get("title")).toBe("hello");
    expect(doc.score).toEqual([1.5, ["TFIDF", "0.5"]]);
  });

  it("query defaults to dialect 2", async () => {
    expect(Redis.Commands.Search.DEFAULT_DIALECT).toBe(2);

    const args = new Query("hello").toRedisArgs();
    expect(args[args.indexOf("DIALECT") + 1]).toBe(2);
  });

  it("query dialect override", async () => {
    const args = new Query("hello").dialect(3).toRedisArgs();
    expect(args[args.indexOf("DIALECT") + 1]).toBe(3);
  });

  it("aggregate request group by reduce", async () => {
    const req = new AggregateRequest("redis").groupBy("@parent", Reducers.count());
    const args = req.toRedisArgs();
    expect(args[0]).toBe("redis");
    expect(args).toContain("GROUPBY");
    expect(args).toContain("REDUCE");
    expect(args).toContain("COUNT");
  });

  it("aggregate request load before dialect", async () => {
    const req = new AggregateRequest("*").load("t1").dialect(2);
    const args = req.toRedisArgs();
    expect(args.indexOf("LOAD")).toBeLessThan(args.indexOf("DIALECT"));
  });

  it("aggregate request defaults to dialect 2", async () => {
    const args = new AggregateRequest("*").toRedisArgs();
    expect(args[args.indexOf("DIALECT") + 1]).toBe(2);
  });

  it("aggregate request apply accepts keyword and hash forms", async () => {
    const keyword = new AggregateRequest("*").apply({ times_ten: "@n * 10" }).toRedisArgs();
    const hash = new AggregateRequest("*").apply({ times_ten: "@n * 10" }).toRedisArgs();
    const expected = ["APPLY", "@n * 10", "AS", "times_ten"];

    expect(keyword.slice(-4)).toEqual(expected);
    expect(hash.slice(-4)).toEqual(expected);
  });

  it("collect reducer fields all", async () => {
    const req = new AggregateRequest("*").groupBy(
      "@color",
      Reducers.collect({ fields: ":all", aliasName: "x" }),
    );
    const reduce = collectReduceTokens(req.toRedisArgs());

    expect(reduce).toEqual(["REDUCE", "COLLECT", "2", "FIELDS", "*", "AS", "x"]);
  });

  it("collect reducer explicit fields sort and limit", async () => {
    const req = new AggregateRequest("*").groupBy(
      "@color",
      Reducers.collect({
        fields: ["@name", "@sweetness"],
        sortBy: [new Desc("@sweetness")],
        limit: [0, 2],
      }).as("fruits"),
    );
    const reduce = collectReduceTokens(req.toRedisArgs());
    expect(reduce).toEqual([
      "REDUCE",
      "COLLECT",
      "11",
      "FIELDS",
      "2",
      "@name",
      "@sweetness",
      "SORTBY",
      "2",
      "@sweetness",
      "DESC",
      "LIMIT",
      0,
      2,
      "AS",
      "fruits",
    ]);

    const narg = Number(reduce[2]);
    expect(reduce.slice(3, reduce.indexOf("AS")).length).toEqual(narg);
  });

  it("collect reducer distinct is placed after fields and counted", async () => {
    const req = new AggregateRequest("*").groupBy(
      "@color",
      Reducers.collect({ fields: ":all", distinct: true, aliasName: "x" }),
    );
    const reduce = collectReduceTokens(req.toRedisArgs());
    expect(reduce).toEqual(["REDUCE", "COLLECT", "3", "FIELDS", "*", "DISTINCT", "AS", "x"]);
    expect(reduce.indexOf("DISTINCT")).toBeGreaterThan(reduce.indexOf("FIELDS"));
  });

  it("collect reducer plain string sort is ascending", async () => {
    const req = new AggregateRequest("*").groupBy(
      "@color",
      Reducers.collect({ fields: ["@n"], sortBy: ["@n"] }),
    );
    const reduce = collectReduceTokens(req.toRedisArgs());

    expect(reduce).toEqual(["REDUCE", "COLLECT", "6", "FIELDS", "1", "@n", "SORTBY", "1", "@n"]);
  });

  it("collect reducer rejects empty fields", async () => {
    await expect(async () => {
      Reducers.collect({ fields: [] });
    }).rejects.toThrow(ArgumentError);
  });

  it("search resp2 basic", async () => {
    const result = RP.search([2, "doc1", ["title", "Hello"], "doc2", ["title", "Bye"]]);
    expect(result!.total).toBe(2);
    expect(result!.length).toBe(2);
    expect(result!.get(0)!.id).toBe("doc1");
    expect(result!.get(0)!.get("title")).toBe("Hello");
  });

  it("search resp2 nocontent", async () => {
    const result = RP.search([2, "doc1", "doc2"], { noContent: true });
    expect(result!.total).toBe(2);
    expect([...result!].map((e) => e.id)).toEqual(["doc1", "doc2"]);
    expect(result!.get(0)!.attributes).toBeEmpty();
  });

  it("search resp2 with scores", async () => {
    const result = RP.search([1, "doc1", "1.5", ["title", "Hi"]], { withScores: true });
    expect(result!.get(0)!.score).toBeWithinDelta(1.5, 0.001);
    expect(result!.get(0)!.score).toBeTypeOf("number");
    expect(result!.get(0)!.get("title")).toBe("Hi");
  });

  it("search resp2 with scores and nocontent", async () => {
    const result = RP.search([2, "doc1", "1.5", "doc2", "0.9"], {
      withScores: true,
      noContent: true,
    });
    expect(result!.get(1)!.id).toBe("doc2");
    expect(result!.get(1)!.score).toBeWithinDelta(0.9, 0.001);
    expect(result!.get(1)!.score).toBeTypeOf("number");
  });

  it("search score explainscore keeps explanation with float score", async () => {
    const result = RP.search([1, "doc1", ["1.5", ["TFIDF", "0.5"]], ["title", "Hi"]], {
      withScores: true,
    });
    expect(result!.get(0)!.score).toEqual([1.5, ["TFIDF", "0.5"]]);
  });

  it("search decode fields parses json", async () => {
    const result = RP.search([1, "d", ["meta", '{"a":1}']], { decodeFields: { meta: true } });
    expect(result!.get(0)!.get("meta")).toEqual({ a: 1 });
  });

  it("search decode fields falls back on non json", async () => {
    const result = RP.search([1, "d", ["meta", "plain"]], { decodeFields: { meta: true } });
    expect(result!.get(0)!.get("meta")).toBe("plain");
  });

  it("search decode fields with symbol keys resp2", async () => {
    const result = RP.search([1, "d", ["meta", '{"a":1}']], { decodeFields: { meta: true } });
    expect(result!.get(0)!.get("meta")).toEqual({ a: 1 });
  });

  it("search decode fields with symbol keys resp3", async () => {
    const reply = {
      total_results: 1,
      results: [{ id: "d", extra_attributes: { meta: '{"a":1}' } }],
    };
    const result = RP.search(reply, { decodeFields: { meta: true } });
    expect(result!.get(0)!.get("meta")).toEqual({ a: 1 });
  });

  it("search resp3 map", async () => {
    const reply = {
      total_results: 1,
      results: [{ id: "doc1", extra_attributes: { title: "Hello" }, score: 2.0 }],
    };
    const result = RP.search(reply);
    expect(result!.total).toBe(1);
    expect(result!.get(0)!.id).toBe("doc1");
    expect(result!.get(0)!.get("title")).toBe("Hello");
    expect(result!.get(0)!.score).toBeWithinDelta(2.0, 0.001);
  });

  it("search resp3 exposes server warnings", async () => {
    const reply = {
      total_results: 1,
      results: [{ id: "doc1", extra_attributes: { title: "Hello" } }],
      warning: ["Timeout limit was reached"],
    };
    const result = RP.search(reply);
    expect(result!.warnings).toEqual(["Timeout limit was reached"]);
  });

  it("search warnings default to empty", async () => {
    const resp3 = RP.search({ total_results: 0, results: [] });
    expect(resp3!.warnings).toEqual([]);

    const resp2 = RP.search([1, "doc1", ["title", "Hello"]]);
    expect(resp2!.warnings).toEqual([]);
  });

  it("aggregate resp2 rows", async () => {
    const result = RP.aggregate([2, ["k", "a", "n", "1"], ["k", "b", "n", "2"]]);
    expect(result!.length).toBe(2);
    expect(result!.get(0)!).toEqual({ k: "a", n: "1" });
    expect(result!.cursor).toBeNull();
  });

  it("aggregate with cursor", async () => {
    const result = RP.aggregate([[1, ["k", "a"]], 42]);
    expect(result!.cursor).toBe(42);
    expect(result!.get(0)!).toEqual({ k: "a" });
  });

  it("aggregate collect column resp2 entries become hashes", async () => {
    const reply = [
      1,
      [
        "color",
        "red",
        "fruits",
        [
          ["name", "apple", "sweetness", "4"],
          ["name", "strawberry", "sweetness", "3"],
        ],
      ],
    ];
    const row = RP.aggregate(reply)!.get(0)!;
    expect(row["color"]).toBe("red");
    expect(row["fruits"]).toEqual([
      { name: "apple", sweetness: "4" },
      { name: "strawberry", sweetness: "3" },
    ]);
  });

  it("aggregate collect column resp3 entries stay hashes", async () => {
    const reply = {
      results: [
        { extra_attributes: { color: "red", fruits: [{ name: "apple", sweetness: "4" }] } },
      ],
    };
    const row = RP.aggregate(reply)!.get(0)!;
    expect(row["fruits"]).toEqual([{ name: "apple", sweetness: "4" }]);
  });

  it("aggregate array of scalars column is left untouched", async () => {
    const row = RP.aggregate([1, ["k", "a", "values", ["10", "3", "8"]]])!.get(0)!;
    expect(row["values"]).toEqual(["10", "3", "8"]);
  });

  it("combine method emits zero valued params", async () => {
    expect(CombineResultsMethod.linear({ alpha: 0, beta: 0 }).args()).toEqual([
      "COMBINE",
      "LINEAR",
      "4",
      "ALPHA",
      "0",
      "BETA",
      "0",
    ]);
    expect(CombineResultsMethod.rrf({ window: 0, constant: 0 }).args()).toEqual([
      "COMBINE",
      "RRF",
      "4",
      "WINDOW",
      "0",
      "CONSTANT",
      "0",
    ]);
  });

  it("combine method omits nil params", async () => {
    expect(CombineResultsMethod.linear({ alpha: 0.5 }).args()).toEqual([
      "COMBINE",
      "LINEAR",
      "2",
      "ALPHA",
      "0.5",
    ]);
    expect(CombineResultsMethod.rrf().args()).toEqual(["COMBINE", "RRF", "0"]);
  });

  it("hybrid resp3 map", async () => {
    const reply = {
      total_results: 2,
      results: [
        { __key: "item:1", __score: "0.5" },
        { __key: "item:2", __score: "0.4" },
      ],
      warnings: [],
      execution_time: 1.5,
    };
    const result = RP.hybrid(reply);
    expect(result!.total).toBe(2);
    expect(result!.length).toBe(2);
    expect(result!.get(0)!["__key"]).toBe("item:1");
    expect(result!.executionTime).toBeWithinDelta(1.5, 0.001);
    expect(result!.isCursor()).toBeFalsy();
  });

  it("hybrid resp2 flat array", async () => {
    const reply = [
      "total_results",
      1,
      "results",
      [["__key", "item:1", "__score", "0.5", "color", "red"]],
      "warnings",
      [],
    ];
    const result = RP.hybrid(reply);
    expect(result!.total).toBe(1);
    expect(result!.get(0)!["__key"]).toBe("item:1");
    expect(result!.get(0)!["color"]).toBe("red");
  });

  it("hybrid cursor reply", async () => {
    const result = RP.hybrid(["SEARCH", 111, "VSIM", 222, "warnings", []]);
    expect(result!.isCursor()).toBeTruthy();
    expect(result!.searchCursor).toBe(111);
    expect(result!.vsimCursor).toBe(222);
    expect(result!.rows).toBeEmpty();
  });

  it("hashify info", async () => {
    expect(RP.hashifyInfo(["index_name", "idx", "num_docs", "5"])).toEqual({
      index_name: "idx",
      num_docs: "5",
    });
  });

  it("config get nested pairs", async () => {
    expect(RP.configGet([["TIMEOUT", "500"]])).toEqual({ TIMEOUT: "500" });
  });

  it("syndump", async () => {
    expect(RP.syndump(["guy", ["g1"]])).toEqual({ guy: ["g1"] });
  });

  it("spellcheck resp2", async () => {
    const parsed = RP.spellcheck([["TERM", "helo", [["0.5", "hello"]]]]);
    expect(parsed).toEqual({ helo: [{ suggestion: "hello", score: "0.5" }] });
  });

  it("spellcheck resp3", async () => {
    const parsed = RP.spellcheck({ results: { hell: [{ hello: 1.0 }] } });
    expect(parsed).toEqual({ hell: [{ suggestion: "hello", score: 1.0 }] });
  });
});
