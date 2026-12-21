const nativeFetch = globalThis.fetch;

globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const response = await nativeFetch(input, init);
  const mode = init?.redirect ?? (input instanceof Request ? input.redirect : "follow");
  if (mode !== "follow") return response;
  const requested = new URL(input instanceof Request ? input.url : String(input), location.href);
  requested.hash = "";
  if (!response.redirected && response.url && response.url !== requested.href) {
    Object.defineProperty(response, "redirected", { value: true });
  }
  return response;
};
