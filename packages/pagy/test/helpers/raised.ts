export function raised(block: () => unknown): Error {
  try {
    block();
  } catch (error) {
    return error as Error;
  }
  throw new Error("expected the block to raise");
}

export async function raisedAsync(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }
  throw new Error("expected the promise to reject");
}
