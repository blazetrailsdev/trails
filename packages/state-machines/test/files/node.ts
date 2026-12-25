export class Node {
  name: any;
  value: any;
  machine: any;

  constructor(name: any = null, value: any = null, machine: any = null) {
    this.name = name;
    this.value = value;
    this.machine = machine;
  }

  context(block: () => unknown): unknown {
    return block();
  }
}
