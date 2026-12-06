const IOS_VERSION_REGEX = /CPU (?:iPhone |iPod )?OS ([\d_]+) like Mac OS X/;

const Windows: Readonly<Record<string, string>> = Object.freeze({
  "Windows NT 10.0": "Windows 10",
  "Windows NT 6.3": "Windows 8.1",
  "Windows NT 6.2": "Windows 8",
  "Windows NT 6.1": "Windows 7",
  "Windows NT 6.0": "Windows Vista",
  "Windows NT 5.2": "Windows XP x64 Edition",
  "Windows NT 5.1": "Windows XP",
  "Windows NT 5.01": "Windows 2000, Service Pack 1 (SP1)",
  "Windows NT 5.0": "Windows 2000",
  "Windows NT 4.0": "Windows NT 4.0",
  "Windows 98": "Windows 98",
  "Windows 95": "Windows 95",
  "Windows CE": "Windows CE",
});

export const OperatingSystems = {
  IOS_VERSION_REGEX,
  Windows,

  normalizeOs(os: string | null | undefined): string | null {
    return (
      (os != null && Object.hasOwn(Windows, os) ? Windows[os] : null) ??
      OperatingSystems.normalizeMacOsX(os) ??
      OperatingSystems.normalizeIos(os) ??
      OperatingSystems.normalizeChromeOs(os) ??
      os ??
      null
    );
  },

  /** @internal */
  normalizeChromeOs(os: string | null | undefined): string | null {
    const m = os?.match(/CrOS\s([^\s]+)\s(\d+(\.\d+)*)/);
    if (m) {
      if (m[2] == null) {
        return "ChromeOS";
      } else {
        const version = m[2];
        return `ChromeOS ${version}`;
      }
    }
    return null;
  },

  /** @internal */
  normalizeIos(os: string | null | undefined): string | null {
    const m = os?.match(IOS_VERSION_REGEX);
    if (m) {
      if (m[1] == null) {
        return "iOS";
      } else {
        const version = m[1].replaceAll("_", ".");
        return `iOS ${version}`;
      }
    }
    return null;
  },

  /** @internal */
  normalizeMacOsX(os: string | null | undefined): string | null {
    const m = os?.match(/(?:Intel|PPC) Mac OS X\s*([0-9_.]+)?/);
    if (m) {
      if (m[1] == null) {
        return "OS X";
      } else {
        const version = m[1].replaceAll("_", ".");
        return `OS X ${version}`;
      }
    }
    return null;
  },
};
