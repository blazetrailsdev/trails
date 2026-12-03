export function teapot(this: { head(status: string | number): void }): void {
  this.head(418);
}
