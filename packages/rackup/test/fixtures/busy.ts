export const Busy = (_env: unknown) => {
  const end = performance.now() + 1000;
  while (performance.now() < end);
  return [200, { "content-type": "text/plain" }, ["ts"]];
};
