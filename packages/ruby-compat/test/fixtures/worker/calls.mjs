export function sum(bytes) {
  return bytes.reduce((memo, byte) => memo + byte, 0);
}

export function spin(ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) continue;
  return "done";
}

export async function raise(message) {
  throw new RangeError(message);
}
