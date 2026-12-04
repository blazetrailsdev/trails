export interface Sprocket {
  id: number;
  created_at: string;
  maker_name: string;
  serial_number: number;
}

export class SprocketsController {
  declare sprocket: Sprocket;

  show(): void {}
}
