export class Washer {
  pitch = 1;
}

export class BoltsController {
  declare head: { head_size: number; drive_kind: string };
  declare bolts: { bolt_length: number }[];
  declare washer: Washer;
  declare indexed: Record<string, number>;
  declare optional: { head_size?: number };
  declare mapped: Map<string, number>;
  declare tupled: [number, string];
  declare maybe: { head_size: number } | null;

  index(): void {}

  show(): void {}

  raw(): void {}

  plain(): void {}

  indexed(): void {}

  optional(): void {}

  mapped(): void {}

  tupled(): void {}

  maybe(): void {}

  clash(): void {}
}
