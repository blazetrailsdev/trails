export class Base {
  declare render: {
    <J>(options: { json?: J; status?: string | number }): void;
  };
}
