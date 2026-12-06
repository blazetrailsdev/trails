/** @nativeForm `a.at(-1)` */
export function tagged(a: unknown[]): unknown {
  return a.at(-1);
}

export function untagged(): void {}

/** @nativeForm `a[0]` */
export function hidden(): void {}

export class Holder {
  /** @nativeForm `a.includes(x)` */
  member(): void {}
}

export const table = {
  /** @nativeForm `"k" in h` */
  entry: (): void => {},
};
