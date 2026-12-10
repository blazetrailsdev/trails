declare module "memjs" {
  const memjs: {
    Client: { create(serversStr?: string, options?: Record<string, unknown>): unknown };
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
