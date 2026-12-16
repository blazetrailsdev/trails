#!/usr/bin/env python3
import json
import re
import shlex
import sys

SEPARATORS = {";", "&", "&&", "|", "||", "(", ")", "{", "}", "`", "$(", "\n", "!"}
KEYWORDS = {"then", "do", "else", "elif", "if", "while", "until", "time", "exec", "command", "builtin", "nohup", "sudo", "xargs", "nice", "env", "timeout"}
VALUE_FLAGS = {
    "sudo": {"-u", "-g", "-C", "-D", "-h", "-p", "-r", "-t", "-U", "--user", "--group", "--chdir"},
    "nice": {"-n", "--adjustment"},
    "timeout": {"-k", "-s", "--signal", "--kill-after"},
    "xargs": {"-d", "-E", "-I", "-L", "-P", "-n", "-s", "-a"},
    "env": {"-u", "-C", "--unset", "--chdir"},
}
POSITIONAL = {"timeout": 1}
SHELLS = {"bash", "sh", "zsh", "dash"}
ASSIGNMENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")


def strip_heredocs(script):
    out, lines, i = [], script.split("\n"), 0
    while i < len(lines):
        out.append(lines[i])
        tags = re.findall(r"(?<![<\w$(])<<(?!<)-?\s*['\"]?([A-Za-z_][A-Za-z0-9_]*)['\"]?", lines[i])
        i += 1
        for tag in tags:
            while i < len(lines) and lines[i].strip() != tag:
                i += 1
            i += 1
    return "\n".join(out)


def tokens(script):
    lexer = shlex.shlex(script.replace("`", " ` ").replace("$(", " $( "), posix=True, punctuation_chars=";&|(){}!")
    lexer.whitespace = " \t\r"
    lexer.commenters = ""
    lexer.wordchars += "$`=/.-:@%+,~*?[]^#"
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
        elif word.startswith("#") and (start or i == 0 or words[i - 1] != "$"):
            while i + 1 < len(words) and words[i + 1] != "\n":
                i += 1
        elif start and ASSIGNMENT.match(word):
            pass
        elif start and word == "command" and i + 1 < len(words) and words[i + 1] in ("-v", "-V"):
            start = False
            i += 1
        elif start and word in KEYWORDS:
            while i + 1 < len(words) and words[i + 1].startswith("-"):
                i += 1
                if words[i] in VALUE_FLAGS.get(word, ()):
                    i += 1
            i += POSITIONAL.get(word, 0)
        elif start and word == "npx":
            return True
        elif start and word in SHELLS and depth < 3:
            rest = words[i + 1 :]
            flag = next((k for k, w in enumerate(rest) if re.fullmatch(r"-[a-z]*c[a-z]*", w)), None)
            if flag is not None and flag + 1 < len(rest) and runs_npx(rest[flag + 1], depth + 1):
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
