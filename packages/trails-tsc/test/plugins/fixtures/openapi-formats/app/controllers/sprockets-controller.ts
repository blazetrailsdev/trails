export interface Sprocket {
  id: number;
  created_at: string;
}

export class SprocketsController {
  declare sprocket: Sprocket;

  show(): void {}
}
