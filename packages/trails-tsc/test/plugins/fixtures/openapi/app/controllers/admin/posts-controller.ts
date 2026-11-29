declare const count: number;

export class PostsController {
  declare render: <J>(options: { json?: J; status?: string | number }) => void;

  index(): void {
    this.render({ json: { count } });
  }
}
