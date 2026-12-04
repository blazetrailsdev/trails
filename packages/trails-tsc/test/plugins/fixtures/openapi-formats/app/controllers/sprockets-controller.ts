import type { Money } from "../types/money.js";

export interface Sprocket {
  id: number;
  created_at: string;
  maker_name: string;
  serial_number: number;
}

export class SprocketsController {
  declare sprocket: Sprocket;
  declare settings: { some_value: string; inner_hash: { deep_key: number } };

  declare priced: { unit_price: Money; extra_fee: number };
  declare prices: Money[];
  declare maybe: { unit_price: Money } | null;
  declare pair: [Money, { inner_key: number }];
  declare settings_list: { some_value: string }[];

  index(): void {}

  options(): void {}

  listing(): void {}

  show(): void {}
}
