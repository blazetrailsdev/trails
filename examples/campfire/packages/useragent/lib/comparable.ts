export interface ComparableHost {
  compareTo(other: unknown): number | false | null;
}

function cmpTruthy(c: number | false | null): c is number {
  return c !== null && c !== false;
}

export const Comparable = {
  lessThan(this: ComparableHost, other: unknown): boolean {
    const c = this.compareTo(other);
    return cmpTruthy(c) ? c === -1 : false;
  },

  lessThanOrEqual(this: ComparableHost, other: unknown): boolean {
    const c = this.compareTo(other);
    return cmpTruthy(c) ? c === -1 || c === 0 : false;
  },

  equals(this: ComparableHost, other: unknown): boolean {
    const c = this.compareTo(other);
    return cmpTruthy(c) ? c === 0 : false;
  },

  greaterThan(this: ComparableHost, other: unknown): boolean {
    const c = this.compareTo(other);
    return cmpTruthy(c) ? c === 1 : false;
  },

  greaterThanOrEqual(this: ComparableHost, other: unknown): boolean {
    const c = this.compareTo(other);
    return cmpTruthy(c) ? c === 1 || c === 0 : false;
  },
};
