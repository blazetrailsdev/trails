declare module "openid/http.js" {
  type Callback = (body: unknown, headers?: Record<string, string>, code?: number) => void;

  const http: {
    get(getUrl: string, params: unknown, callback: Callback, redirects?: number): void;
    post(
      postUrl: string,
      data: Record<string, string>,
      callback: Callback,
      redirects?: number,
    ): void;
  };
  export default http;
}
