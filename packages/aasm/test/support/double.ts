/* eslint-disable @typescript-eslint/no-explicit-any */
export function double(methods: Record<string, unknown> = {}): any {
  const object: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(methods)) object[name] = () => value;
  return object;
}
