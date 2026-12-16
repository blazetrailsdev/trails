#!/usr/bin/env python3
import json
import re
import shlex
import sys

SEPARATORS = {";", "&", "&&", "|", "||", "(", ")", "{", "}", "`", "$(", "\n", "!"}
KEYWORDS = {"then", "do", "else", "elif", "if", "while", "until", "time", "exec", "command", "builtin", "nohup", "sudo", "xargs", "nice", "env"}
WITH_ARGUMENT = {"timeout"}
SHELLS = {"bash", "sh", "zsh", "dash"}
ASSIGNMENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")


def strip_heredocs(script):
    out, lines, i = [], script.split("\n"), 0
    while i < len(lines):
        out.append(lines[i])
        tags = re.findall(r"<<-?\s*['\"]?([A-Za-z_][A-Za-z0-9_]*)['\"]?", lines[i])
        i += 1
        for tag in tags:
            while i < len(lines) and lines[i].strip() != tag:
                i += 1
            i += 1
    return "\n".join(out)


def tokens(script):
    lexer = shlex.shlex(script.replace("`", " ` ").replace("$(", " $( "), posix=True, punctuation_chars=";&|(){}!")
    lexer.whitespace = " \t\r"
    lexer.wordchars += "$`=/.-:@%+,~*?[]^"
    try:
        return list(lexer)
    except ValueError:
        return script.split()


def runs_npx(script, depth=0):
    words = tokens(strip_heredocs(script))
    start = True
    i = 0
    while i < len(words):
        word = words[i]
        if word in SEPARATORS or all(c in ";&|(){}!\n" for c in word):
            start = True
        elif start and ASSIGNMENT.match(word):
            pass
        elif start and word in KEYWORDS:
            while i + 1 < len(words) and words[i + 1].startswith("-"):
                i += 1
        elif start and word in WITH_ARGUMENT:
            while i + 1 < len(words) and words[i + 1].startswith("-"):
                i += 1
            i += 1
        elif start and word == "npx":
            return True
        elif start and word in SHELLS and depth < 3:
            rest = words[i + 1 :]
            if "-c" in rest and rest.index("-c") + 1 < len(rest) and runs_npx(rest[rest.index("-c") + 1], depth + 1):
                return True
            start = False
        else:
            start = False
        i += 1
    return False


command = json.load(sys.stdin).get("tool_input", {}).get("command", "")
if runs_npx(command):
    print('Do not use npx: run a workspace tool with `pnpm exec <tool>` (or its `pnpm <script>`). See CLAUDE.md, "Working in this repo".', file=sys.stderr)
    sys.exit(2)
