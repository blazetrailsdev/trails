export class Washer {
  pitch = 1;
}

export class BoltsController {
  declare head: { head_size: number; drive_kind: string };
  declare bolts: { bolt_length: number }[];
  declare washer: Washer;

  index(): void {}

  show(): void {}

  raw(): void {}

  plain(): void {}
}
