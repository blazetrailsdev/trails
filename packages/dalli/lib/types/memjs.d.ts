declare module "memjs" {
  const memjs: {
    Server: new (
      host: string,
      port: number,
      username: string | undefined,
      password: string | undefined,
      options: Record<string, unknown>,
    ) => unknown;
    Utils: {
      makeRequestBuffer(
        opcode: number,
        key: string | Buffer,
        extras: string | Buffer,
        value: string | Buffer,
        opaque: number,
      ): Buffer;
    };
  };
  export default memjs;
}
