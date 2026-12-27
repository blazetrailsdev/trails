export async function resolveMx(hostname: string) {
  return [{ exchange: hostname, priority: 0 }];
}
export default { resolveMx };
