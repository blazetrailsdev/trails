declare module "virtual:trails-package-urls" {
  const urls: Record<string, string>;
  export default urls;
}

declare module "@rails/actioncable/src" {
  export const adapters: { WebSocket: typeof WebSocket };
}

declare module "@hotwired/turbo-rails";
