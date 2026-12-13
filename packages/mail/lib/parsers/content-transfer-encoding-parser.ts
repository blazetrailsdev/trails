/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unnecessary-type-assertion, no-useless-assignment, prefer-const, unused-imports/no-unused-vars */
import { extend } from "@blazetrails/ruby-compat/include";
import { b } from "@blazetrails/ruby-compat/string/b";
import { Struct } from "@blazetrails/ruby-compat/struct";
import { Field } from "../field.js";
import { ContentTransferEncodingElement } from "../elements/content-transfer-encoding-element.js";
import { ParserTools } from "../parser-tools.js";
import { Utilities } from "../utilities.js";

export const ContentTransferEncodingStruct = Struct.new<"encoding" | "error", { encoding: string; error: unknown }>("encoding", "error");

export const ContentTransferEncodingParser = extend(
  {
    ContentTransferEncodingStruct,
    /** @internal */
    _transKeys: [0, 0, 9, 126, 10, 10, 9, 32, 10, 10, 9, 32, 10, 10, 9, 32, 9, 126, 1, 244, 1, 244, 10, 10, 9, 32, 0, 244, 128, 191, 160, 191, 128, 191, 128, 159, 144, 191, 128, 191, 128, 143, 9, 126, 9, 59, 9, 59, 9, 40, 9, 40, 0, 0, 0],
    /** @internal */
    _keySpans: [0, 118, 1, 24, 1, 24, 1, 24, 118, 244, 244, 1, 24, 245, 64, 32, 64, 32, 48, 64, 16, 118, 51, 51, 32, 32, 0],
    /** @internal */
    _indexOffsets: [0, 0, 119, 121, 146, 148, 173, 175, 200, 319, 564, 809, 811, 836, 1082, 1147, 1180, 1245, 1278, 1327, 1392, 1409, 1528, 1580, 1632, 1665, 1698],
    /** @internal */
    _indicies: [
      0, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 3, 3, 3, 3, 3, 3, 3, 4, 1, 3, 3, 3, 3, 3, 1, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 1, 1, 1, 1, 1, 1, 1, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 1, 1, 1, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 1, 5, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 6, 1, 7, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 7, 1, 8, 1, 9, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 9, 1, 10, 1, 1, 1, 11, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 10, 12, 12, 12, 12, 12, 12, 12, 13, 1, 12, 12, 12, 12, 12, 1, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 1, 1, 1, 1, 1, 1, 1, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 1, 1, 1, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 1, 14, 14, 14, 14, 14, 14, 14, 14, 14, 1, 14, 14, 15, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 16, 17, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 18, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 20, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 22, 21, 21, 23, 24, 24, 24, 25, 1, 26, 26, 26, 26, 26, 26, 26, 26, 26, 1, 26, 26, 27, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 28, 29, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 30, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 32, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 34, 33, 33, 35, 36, 36, 36, 37, 1, 38, 1, 26, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 26, 1, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 32, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 34, 33, 33, 35, 36, 36, 36, 37, 1, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26,
      26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 1, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 1, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 1, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 1, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 1, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 1, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 33, 1, 39, 1, 1, 1, 40, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 39, 41, 41, 41, 41, 41, 41, 41, 42, 1, 41, 41, 41, 41, 41, 1, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 1, 43, 1, 1, 1, 1, 1, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 1, 1, 1, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 41, 1, 7, 1, 1, 1, 44, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 7, 1, 1, 1, 1, 1, 1, 1, 45, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 9, 1, 46, 1, 1, 1, 47, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 46, 1, 1, 1, 1, 1, 1, 1, 48, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 49, 1, 9, 1, 1, 1, 50, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 9, 1, 1, 1, 1, 1, 1, 1, 51, 1, 49, 1, 1, 1, 52, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 49, 1, 1, 1, 1, 1, 1, 1, 53, 1, 1, 0,
    ],
    /** @internal */
    _transTargs: [1, 0, 2, 21, 8, 3, 5, 22, 7, 24, 1, 2, 21, 8, 10, 11, 10, 26, 13, 14, 15, 16, 17, 18, 19, 20, 10, 11, 10, 26, 13, 14, 15, 16, 17, 18, 19, 20, 12, 22, 4, 21, 23, 24, 4, 23, 22, 4, 23, 24, 6, 25, 6, 25],
    /** @internal */
    _transActions: [0, 0, 0, 1, 2, 0, 0, 0, 0, 0, 3, 3, 4, 5, 6, 6, 7, 8, 6, 6, 6, 6, 6, 6, 6, 6, 0, 0, 2, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 10, 0, 11, 10, 0, 2, 3, 3, 5, 3, 0, 2, 3, 5],
    /** @internal */
    _eofActions: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 0, 3, 0, 3, 0],
    start: 1,
    firstFinal: 21,
    error: 0,
    enCommentTail: 9,
    enMain: 1,

    parse(data: string | Uint8Array | null): InstanceType<typeof ContentTransferEncodingStruct> {
      const self = ContentTransferEncodingParser as any;
      let p: number, pe: number, eof: number, stack: number[], cs: number, top: number, contentTransferEncoding: any, encodingS: number | null = null, testEof: boolean, _slen: any, _trans: any, _keys: any, _inds: any, _acts: null, _nacts: null, _gotoLevel: number, _resume: number, _eofTrans: number, _again: number, _testEof: number, _out: number, _wide: number;
      data = (data == null ? data : b(data)) as Uint8Array;
      contentTransferEncoding = new ContentTransferEncodingStruct("");
      if (Utilities.isBlank(data)) return contentTransferEncoding;
      encodingS = null;
      p = 0;
      eof = pe = data.length;
      stack = [];
      {
        p ??= 0;
        pe ??= data.length;
        cs = self.start;
        top = 0;
      }
      {
        testEof = false;
        _slen = _trans = _keys = _inds = _acts = _nacts = null;
        _gotoLevel = 0;
        _resume = 10;
        _eofTrans = 15;
        _again = 20;
        _testEof = 30;
        _out = 40;
        while (true) {
          if (_gotoLevel <= 0) {
            if (p == pe) {
              _gotoLevel = _testEof;
              continue;
            }
            if (cs == 0) {
              _gotoLevel = _out;
              continue;
            }
          }
          if (_gotoLevel <= _resume) {
            _keys = cs << 1;
            _inds = self._indexOffsets[cs];
            _slen = self._keySpans[cs];
            _wide = data[p];
            _trans = _slen > 0 && self._transKeys[_keys] <= _wide && _wide <= self._transKeys[_keys + 1] ? self._indicies[_inds + _wide - self._transKeys[_keys]] : self._indicies[_inds + _slen];
            cs = self._transTargs[_trans];
            if (self._transActions[_trans] != 0) {
              switch (self._transActions[_trans]) {
                case 1: {
                  {
                    encodingS = p;
                  }
                  break;
                }
                case 10: {
                  {
                    contentTransferEncoding.encoding = (self.chars(data, encodingS, p - 1) as string).toLowerCase();
                  }
                  break;
                }
                case 3: {
                  {
                    /** @empty */
                  }
                  break;
                }
                case 6: {
                  {
                    /** @empty */
                  }
                  break;
                }
                case 2: {
                  {
                    {
                      stack[top] = cs;
                      top += 1;
                      cs = 9;
                      _gotoLevel = _again;
                      continue;
                    }
                  }
                  break;
                }
                case 9: {
                  {
                    {
                      top -= 1;
                      cs = stack[top];
                      _gotoLevel = _again;
                      continue;
                    }
                  }
                  break;
                }
                case 11: {
                  {
                    contentTransferEncoding.encoding = (self.chars(data, encodingS, p - 1) as string).toLowerCase();
                  }
                  {
                    {
                      stack[top] = cs;
                      top += 1;
                      cs = 9;
                      _gotoLevel = _again;
                      continue;
                    }
                  }
                  break;
                }
                case 4: {
                  {
                    /** @empty */
                  }
                  {
                    encodingS = p;
                  }
                  break;
                }
                case 5: {
                  {
                    /** @empty */
                  }
                  {
                    {
                      stack[top] = cs;
                      top += 1;
                      cs = 9;
                      _gotoLevel = _again;
                      continue;
                    }
                  }
                  break;
                }
                case 7: {
                  {
                    /** @empty */
                  }
                  {
                    {
                      stack[top] = cs;
                      top += 1;
                      cs = 9;
                      _gotoLevel = _again;
                      continue;
                    }
                  }
                  break;
                }
                case 8: {
                  {
                    /** @empty */
                  }
                  {
                    {
                      top -= 1;
                      cs = stack[top];
                      _gotoLevel = _again;
                      continue;
                    }
                  }
                  break;
                }
              }
            }
          }
          if (_gotoLevel <= _again) {
            if (cs == 0) {
              _gotoLevel = _out;
              continue;
            }
            p += 1;
            if (p != pe) {
              _gotoLevel = _resume;
              continue;
            }
          }
          if (_gotoLevel <= _testEof) {
            if (p == eof) {
              switch (self._eofActions[cs]) {
                case 10: {
                  {
                    contentTransferEncoding.encoding = (self.chars(data, encodingS, p - 1) as string).toLowerCase();
                  }
                  break;
                }
                case 3: {
                  {
                    /** @empty */
                  }
                  break;
                }
              }
            }
          }
          if (_gotoLevel <= _out) {
            break;
          }
        }
      }
      if (p != eof || cs < 21) {
        throw new Field.IncompleteParseError(ContentTransferEncodingElement, data, p);
      }
      return contentTransferEncoding;
    },
  },
  ParserTools,
);
