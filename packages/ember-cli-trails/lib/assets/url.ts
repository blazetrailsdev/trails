import "../constants.url.generated.js";
export const Url = {
  name: "EmberCli::Assets::Url",

  REMOTE: /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/)/,

  isRemote(url: string | null): boolean {
    return Url.REMOTE.test(url ?? "");
  },
};
