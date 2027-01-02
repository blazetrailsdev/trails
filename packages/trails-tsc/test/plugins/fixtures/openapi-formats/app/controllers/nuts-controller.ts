export interface Nut {
  id: number;
  name: string;
}

export class NutsController {
  declare nut: Nut;
  declare nuts: Nut[];

  cached(): void {}

  merged(): void {}

  root(): void {}

  late(): void {}

  called(): void {}

  each(): void {}

  listed(): void {}

  collection(): void {}

  inline(): void {}

  inlines(): void {}
}
