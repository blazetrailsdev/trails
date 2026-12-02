export const VERSION = "13.3.0";

export const Version = (() => {
  const [MAJOR, MINOR, BUILD, ...OTHER] = VERSION.split(".");

  return { MAJOR, MINOR, BUILD, OTHER, NUMBERS: [MAJOR, MINOR, BUILD, ...OTHER] };
})();
