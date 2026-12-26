import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { unpack1 } from "@blazetrails/ruby-compat/array";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { RedisClient } from "./redis-client.js";

/** @noRailsEquivalent PERMANENT */
export interface HashRingNode {
  readonly id: string | null;
  readonly config: {
    readonly serverUrl: string;
    readonly serverKey: unknown;
    isResolved(): boolean;
  };
}

/** @noRailsEquivalent PERMANENT */
export interface HashRingDigest {
  digest(str: string): Uint8Array;
}

/** @noRailsEquivalent PERMANENT */
export interface HashRingOptions {
  replicas?: number;
  digest?: HashRingDigest;
}

export class HashRing<N extends HashRingNode = HashRingNode> {
  static readonly POINTS_PER_SERVER = 160;

  /** @internal */
  private static _digest: HashRingDigest | null = null;

  static set digest(digest: HashRingDigest) {
    this._digest = digest;
  }

  static get digest(): HashRingDigest {
    return (this._digest ??= Digest.MD5);
  }

  readonly nodes: readonly N[];
  /** @internal */
  private _replicas: number;
  /** @internal */
  private _ring: Map<number, N>;
  /** @internal */
  private _digest: HashRingDigest;
  /** @internal */
  private _sortedKeys: number[];

  static new<N extends HashRingNode>(
    nodes: N[] = [],
    options: HashRingOptions = {},
  ): HashRing<N> | Promise<HashRing<N>> {
    const unresolved = nodes.find((node) => node.id == null && !node.config.isResolved());
    if (unresolved === undefined) {
      return rbClassNewInstance(this as unknown as { prototype: HashRing<N> }, nodes, options);
    }
    return Promise.resolve(unresolved.config.serverKey).then(() => this.new(nodes, options));
  }

  /** @inventedArm if — PERMANENT */
  protected constructor(
    nodes: N[] = [],
    { replicas = HashRing.POINTS_PER_SERVER, digest = new.target.digest }: HashRingOptions = {},
  ) {
    this._replicas = replicas;
    this._ring = new Map();
    this._digest = digest;
    const ids = new Set<string>();
    this.nodes = Object.freeze([...nodes]);
    for (const node of nodes) {
      const id = node.id ?? node.config.serverUrl;
      if (ids.has(id)) {
        throw new ArgumentError(`duplicate node id: ${rbInspect(id)}`);
      }

      ids.add(id);

      for (let i = 0; i < replicas; i++) {
        this._ring.set(this.serverHashFor(`${id}:${i}`), node);
      }
    }
    this._sortedKeys = [...this._ring.keys()];
    this._sortedKeys.sort((a, b) => a - b);
  }

  nodeFor(key: string): N {
    const hash = this.hashFor(key);
    const idx = this.binarySearch(this._sortedKeys, hash);
    return this._ring.get(this._sortedKeys.at(idx)!)!;
  }

  nodesFor(...keys: (string | string[])[]): Map<N, string[]> {
    const mapping = new Map<N, string[]>();
    for (const key of (keys as unknown[]).flat(Infinity) as string[]) {
      const node = this.nodeFor(key);
      if (!mapping.has(node)) mapping.set(node, []);
      mapping.get(node)!.push(key);
    }
    return mapping;
  }

  /** @internal */
  private hashFor(key: string): number {
    return Zlib.crc32(key);
  }

  /** @internal */
  private serverHashFor(key: string): number {
    return unpack1(this._digest.digest(key), "L>") as number;
  }

  /** @internal */
  private binarySearch(ary: number[], value: number): number {
    let upper = ary.length;
    let lower = 0;

    while (lower < upper) {
      const mid = Math.floor((lower + upper) / 2);
      if (ary[mid] > value) {
        upper = mid;
      } else {
        lower = mid + 1;
      }
    }

    return upper - 1;
  }
}

RedisClient.HashRing = HashRing;
