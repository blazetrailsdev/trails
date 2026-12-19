declare module "../canvas.js" {
  namespace Canvas {
    let decodePngResample16bitValue: (typeof PNGDecoding)["decodePngResample16bitValue"];
    let decodePngResample8bitValue: (typeof PNGDecoding)["decodePngResample8bitValue"];
    let decodePngResample4bitValue: (typeof PNGDecoding)["decodePngResample4bitValue"];
    let decodePngResample2bitValue: (typeof PNGDecoding)["decodePngResample2bitValue"];
    let decodePngResample1bitValue: (typeof PNGDecoding)["decodePngResample1bitValue"];
  }
}

export const PNGDecoding = {
  decodePngResample16bitValue(value: number): number {
    return value >> 8;
  },

  decodePngResample8bitValue(value: number): number {
    return value;
  },

  decodePngResample4bitValue(value: number): number {
    return (value << 4) | value;
  },

  decodePngResample2bitValue(value: number): number {
    return (value << 6) | (value << 4) | (value << 2) | value;
  },

  decodePngResample1bitValue(value: number): number {
    return value === 0x01 ? 0xff : 0x00;
  },
};
