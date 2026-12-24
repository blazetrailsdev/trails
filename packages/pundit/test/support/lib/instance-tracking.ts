export class InstanceTracking {
  static #instances = new WeakMap<object, number>();

  static instances(klass: object): number {
    return InstanceTracking.#instances.get(klass) ?? 0;
  }

  static track(klass: object): void {
    InstanceTracking.#instances.set(klass, InstanceTracking.instances(klass) + 1);
  }
}
