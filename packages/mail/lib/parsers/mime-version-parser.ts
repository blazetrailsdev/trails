/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unnecessary-type-assertion, no-useless-assignment, prefer-const, unused-imports/no-unused-vars */
import { extend } from "@blazetrails/ruby-compat/include";
import { b } from "@blazetrails/ruby-compat/string/b";
import { Struct } from "@blazetrails/ruby-compat/struct";
import { Field } from "../field.js";
import { MimeVersionElement } from "../elements/mime-version-element.js";
import { ParserTools } from "../parser-tools.js";
import { Utilities } from "../utilities.js";

export const MimeVersionStruct = Struct.new<"major" | "minor" | "error", { major: string; minor: string | null; error: unknown }>("major", "minor", "error");

export const MimeVersionParser = extend(
  {
    MimeVersionStruct,
    /** @internal */
    _transKeys: [0, 0, 9, 57, 10, 10, 9, 32, 9, 57, 40, 57, 46, 46, 40, 57, 48, 57, 10, 10, 9, 32, 1, 244, 1, 244, 10, 10, 9, 32, 0, 244, 128, 191, 160, 191, 128, 191, 128, 159, 144, 191, 128, 191, 128, 143, 9, 57, 9, 40, 9, 40, 0, 0, 0],
    /** @internal */
    _keySpans: [0, 49, 1, 24, 49, 18, 1, 18, 10, 1, 24, 244, 244, 1, 24, 245, 64, 32, 64, 32, 48, 64, 16, 49, 32, 32, 0],
    /** @internal */
    _indexOffsets: [0, 0, 50, 52, 77, 127, 146, 148, 167, 178, 180, 205, 450, 695, 697, 722, 968, 1033, 1066, 1131, 1164, 1213, 1278, 1295, 1345, 1378, 1411],
    /** @internal */
    _indicies: [
      0, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 3, 1, 1, 1, 1, 1, 1, 1, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 1, 5, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 6, 1, 1, 1, 7, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 6, 1, 1, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 1, 10, 1, 1, 1, 1, 1, 11, 1, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 1, 13, 1, 14, 1, 1, 1, 1, 1, 1, 1, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 1, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 1, 17, 1, 18, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 18, 1, 19, 19, 19, 19, 19, 19, 19, 19, 19, 1, 19, 19, 20, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 21, 22, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 23, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 19, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24, 25, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 26, 27, 26, 26, 28, 29, 29, 29, 30, 1, 31, 31, 31, 31, 31, 31, 31, 31, 31, 1, 31, 31, 32, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 33, 34, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 35, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 37, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 39, 38, 38, 40, 41, 41, 41, 42, 1, 43, 1, 31, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 31, 1, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 37, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 39, 38, 38, 40, 41, 41, 41, 42, 1, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 31, 1, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 1, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36,
      36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 1, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 36, 1, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 1, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 1, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 38, 1, 44, 1, 1, 1, 45, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 44, 1, 1, 1, 1, 1, 1, 1, 46, 1, 1, 1, 1, 1, 1, 1, 47, 47, 47, 47, 47, 47, 47, 47, 47, 47, 1, 18, 1, 1, 1, 48, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 18, 1, 1, 1, 1, 1, 1, 1, 49, 1, 50, 1, 1, 1, 51, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 50, 1, 1, 1, 1, 1, 1, 1, 52, 1, 1, 0,
    ],
    /** @internal */
    _transTargs: [1, 0, 2, 4, 5, 3, 1, 2, 4, 5, 6, 7, 5, 7, 8, 23, 23, 10, 24, 12, 13, 12, 26, 15, 16, 17, 18, 19, 20, 21, 22, 12, 13, 12, 26, 15, 16, 17, 18, 19, 20, 21, 22, 14, 24, 9, 25, 23, 9, 25, 24, 9, 25],
    /** @internal */
    _transActions: [0, 0, 0, 1, 2, 0, 3, 3, 4, 5, 6, 7, 0, 3, 1, 8, 9, 0, 0, 10, 10, 11, 12, 10, 10, 10, 10, 10, 10, 10, 10, 0, 0, 1, 13, 0, 0, 0, 0, 0, 0, 0, 0, 0, 14, 14, 15, 0, 0, 1, 3, 3, 4],
    /** @internal */
    _eofActions: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 14, 0, 3, 0],
    start: 1,
    firstFinal: 23,
    error: 0,
    enCommentTail: 11,
    enMain: 1,

    parse(data: string | Uint8Array | null): InstanceType<typeof MimeVersionStruct> {
      const self = MimeVersionParser as any;
      let p: number, pe: number, eof: number, stack: number[], cs: number, top: number, mimeVersion: any, majorDigitsS: number | null = null, minorDigitsS: number | null = null, testEof: boolean, _slen: any, _trans: any, _keys: any, _inds: any, _acts: null, _nacts: null, _gotoLevel: number, _resume: number, _eofTrans: number, _again: number, _testEof: number, _out: number, _wide: number;
      data = (data == null ? data : b(data)) as Uint8Array;
      if (Utilities.isBlank(data)) return new MimeVersionStruct("", null);
      mimeVersion = new MimeVersionStruct();
      majorDigitsS = minorDigitsS = null;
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
                case 2: {
                  {
                    majorDigitsS = p;
                  }
                  break;
                }
                case 7: {
                  {
                    mimeVersion.major = self.chars(data, majorDigitsS, p - 1);
                  }
                  break;
                }
                case 8: {
                  {
                    minorDigitsS = p;
                  }
                  break;
                }
                case 14: {
                  {
                    mimeVersion.minor = self.chars(data, minorDigitsS, p - 1);
                  }
                  break;
                }
                case 10: {
                  {
                    /** @empty */
                  }
                  break;
                }
                case 3: {
                  {
                    /** @empty */
                  }
                  break;
                }
                case 1: {
                  {
                    {
                      stack[top] = cs;
                      top += 1;
                      cs = 11;
                      _gotoLevel = _again;
                      continue;
                    }
                  }
                  break;
                }
                case 13: {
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
                case 6: {
                  {
                    mimeVersion.major = self.chars(data, majorDigitsS, p - 1);
                  }
                  {
                    {
                      stack[top] = cs;
                      top += 1;
                      cs = 11;
                      _gotoLevel = _again;
                      continue;
                    }
                  }
                  break;
                }
                case 15: {
                  {
                    mimeVersion.minor = self.chars(data, minorDigitsS, p - 1);
                  }
                  {
                    {
                      stack[top] = cs;
                      top += 1;
                      cs = 11;
                      _gotoLevel = _again;
                      continue;
                    }
                  }
                  break;
                }
                case 11: {
                  {
                    /** @empty */
                  }
                  {
                    {
                      stack[top] = cs;
                      top += 1;
                      cs = 11;
                      _gotoLevel = _again;
                      continue;
                    }
                  }
                  break;
                }
                case 12: {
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
                case 5: {
                  {
                    /** @empty */
                  }
                  {
                    majorDigitsS = p;
                  }
                  break;
                }
                case 9: {
                  {
                    /** @empty */
                  }
                  {
                    minorDigitsS = p;
                  }
                  break;
                }
                case 4: {
                  {
                    /** @empty */
                  }
                  {
                    {
                      stack[top] = cs;
                      top += 1;
                      cs = 11;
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
                case 14: {
                  {
                    mimeVersion.minor = self.chars(data, minorDigitsS, p - 1);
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
      if (p != eof || cs < 23) {
        throw new Field.IncompleteParseError(MimeVersionElement, data, p);
      }
      return mimeVersion;
    },
  },
  ParserTools,
);
