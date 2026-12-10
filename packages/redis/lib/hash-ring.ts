import { unpack1 } from "@blazetrails/ruby-compat/array";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { Zlib } from "@blazetrails/ruby-compat/zlib";

/** @noRailsEquivalent PERMANENT */
export interface HashRingNode {
  readonly id: string;
}

export class HashRing<N extends HashRingNode = HashRingNode> {
  static readonly POINTS_PER_SERVER = 160;

  readonly ring: Map<number, N>;
  readonly sortedKeys: number[];
  readonly replicas: number;
  readonly nodes: N[];

  constructor(nodes: N[] = [], replicas: number = HashRing.POINTS_PER_SERVER) {
    this.replicas = replicas;
    this.ring = new Map();
    this.nodes = [];
    this.sortedKeys = [];
    for (const node of nodes) {
      this.addNode(node);
    }
  }

  addNode(node: N): void {
    this.nodes.push(node);
    for (let i = 0; i < this.replicas; i++) {
      const key = this.serverHashFor(`${node.id}:${i}`);
      this.ring.set(key, node);
      this.sortedKeys.push(key);
    }
    this.sortedKeys.sort((a, b) => a - b);
  }

  removeNode(node: N): number {
    for (let i = this.nodes.length - 1; i >= 0; i--) {
      if (this.nodes[i].id === node.id) this.nodes.splice(i, 1);
    }
    for (let i = 0; i < this.replicas; i++) {
      const key = this.serverHashFor(`${node.id}:${i}`);
      this.ring.delete(key);
    }
    const kept = this.sortedKeys.filter((key) => this.ring.has(key));
    this.sortedKeys.splice(0, this.sortedKeys.length, ...kept);
    return this.replicas;
  }

  getNode(key: string): N {
    const hash = this.hashFor(key);
    const idx = this.binarySearch(this.sortedKeys, hash);
    return this.ring.get(this.sortedKeys.at(idx)!)!;
  }

  iterNodes(key: string, block: (node: N) => unknown): [null, null] | void {
    if (this.ring.size === 0) return [null, null];

    const crc = this.hashFor(key);
    const pos = this.binarySearch(this.sortedKeys, crc);
    for (let n = 0; n < this.ring.size; n++) {
      block(this.ring.get(this.sortedKeys[(pos + n) % this.ring.size])!);
    }
  }

  /** @internal */
  private hashFor(key: string): number {
    return Zlib.crc32(key);
  }

  /**
   * @internal
   * @missingRailsArgs unpack1 — PERMANENT
   */
  private serverHashFor(key: string): number {
    return unpack1(Digest.MD5.digest(key), "L>") as number;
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
