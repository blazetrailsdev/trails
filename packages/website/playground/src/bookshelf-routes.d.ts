export {};

declare module "@blazetrails/actionpack" {
  namespace ActionController {
    interface Base {
      rootPath(...args: unknown[]): string;
    }
  }
}
