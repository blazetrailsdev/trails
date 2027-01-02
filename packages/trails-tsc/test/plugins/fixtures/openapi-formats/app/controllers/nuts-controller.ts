import { Model } from "../../../../../../../activemodel/lib/model.js";

export interface Nut {
  id: number;
  name: string;
}

export class Shell extends Model {}

export class NutsController {
  declare pair: [Nut, Nut];
  declare shell: Shell;
  declare index: Map<string, { nut_id: number }>;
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

  paired(): void {}

  trailing(): void {}

  deep(): void {}

  shared(): void {}

  shelled(): void {}

  mapped(): void {}
}
