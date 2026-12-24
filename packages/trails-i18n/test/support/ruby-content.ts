export async function content(this: { filepath: string }): Promise<Record<string, unknown>> {
  return { ...(await import(this.filepath)) };
}
