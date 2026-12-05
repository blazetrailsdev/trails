export class Washer {
  pitch = 1;
}

export class BoltsController {
  declare head: { head_size: number; drive_kind: string };
  declare bolts: { bolt_length: number }[];
  declare washer: Washer;
  declare indexed_value: Record<string, number>;
  declare optional_value: { head_size?: number };
  declare mapped_value: Map<string, number>;
  declare tupled_value: [number, string];
  declare maybe_value: { head_size: number } | null;
  declare nested_value: { head: { drive_kind: string } };
  declare flat_value: { head: number };
  declare partial_value: { head: { drive_kind?: string } };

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

  nested(): void {}

  flat(): void {}

  partial(): void {}

  toggled(): void {}
}
