export const raising = (klass: unknown, message: string | RegExp): Error =>
  ({
    asymmetricMatch: (error: unknown): boolean =>
      error instanceof (klass as typeof Error) &&
      (typeof message === "string" ? error.message === message : message.test(error.message)),
    toString: (): string => `${(klass as typeof Error).name} with ${String(message)}`,
  }) as unknown as Error;
