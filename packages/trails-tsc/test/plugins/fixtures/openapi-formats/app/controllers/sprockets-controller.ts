export interface Sprocket {
  id: number;
  created_at: string;
  maker_name: string;
  serial_number: number;
}

export class SprocketsController {
  declare sprocket: Sprocket;
  declare settings: { some_value: string; inner_hash: { deep_key: number } };

  index(): void {}

  show(): void {}
}
