#!/usr/bin/env python3
"""compile.py PRODUCT_DIR OUT_DIR: structured architecture -> machine-readable contracts.

Reads every *.md in PRODUCT_DIR (FORMAT.md), validates strictly, and either writes
current.json, pending.json, unresolved.json, actions.json (OUT_DIR) and PRODUCT.md
(beside PRODUCT_DIR), or prints every error and writes nothing. Deterministic.
"""
import base64
import json
import os
import posixpath
import re
import sys

INPUT_ROOT = "D:/scratch/vr-blind/input"
OUTPUTS = ("current.json", "pending.json", "unresolved.json", "actions.json")
STATES = ("current", "pending", "disputed", "unknown")
SOURCE_KINDS = ("decision", "contract", "doc", "code")
PLATFORMS = ("windows", "macos")
INTERFACES = ("window", "cli", "service", "http", "internal")
OPS = ("is", "is_not", "contains", "not_contains", "matches", "at_least", "at_most", "length", "unchanged")
REQUIRED = ("id", "title", "state", "statement", "sources", "platforms")
ALLOWED = REQUIRED + ("question", "cases")
ID_RE = re.compile(r"VR-([A-Z]{2,8})-([0-9]{3})")
CASE_RE = re.compile(r"[PNB][1-9][0-9]*")
WORD_RE = re.compile(r"[A-Za-z][A-Za-z0-9_-]*")
FIELD_RE = re.compile(r"[A-Za-z][A-Za-z0-9_-]*")
FENCE_RE = re.compile(r"^( {0,3})(`{3,}|~{3,})(.*)$")


class Errors:
    def __init__(self):
        self.items = []

    def add(self, file, ident, message):
        self.items.append("%s: %s: %s" % (file, ident or "-", message))


def strict_json(text):
    def pairs(items):
        seen = {}
        for key, value in items:
            if key in seen:
                raise ValueError("duplicate key %r" % key)
            seen[key] = value
        return seen

    def constant(name):
        raise ValueError("%s is not JSON" % name)

    return json.loads(text, object_pairs_hook=pairs, parse_constant=constant)


def read_text(path):
    with open(path, "rb") as handle:
        return handle.read().decode("utf-8")


def write_json(path, value):
    write_text(path, json.dumps(value, indent=2, sort_keys=True, ensure_ascii=False) + "\n")


def write_text(path, text):
    with open(path, "wb") as handle:
        handle.write(text.encode("utf-8"))


def blocks(name, text, errors):
    """Yield (tag, first_line, body) for each ```json <tag> fence."""
    lines = text.split("\n")
    index = 0
    while index < len(lines):
        match = FENCE_RE.match(lines[index].rstrip("\r"))
        if not match:
            index += 1
            continue
        fence, info = match.group(2), match.group(3).strip()
        end = index + 1
        while end < len(lines):
            close = lines[end].strip()
            if close.startswith(fence) and set(close) == {fence[0]}:
                break
            end += 1
        if end == len(lines):
            errors.add(name, "line %d" % (index + 1), "code fence is never closed")
            return
        body = "\n".join(lines[index + 1:end])
        words = info.split()
        if words and words[0].lower().startswith("json"):
            if words in (["json", "requirement"], ["json", "actions"]):
                yield words[1], index + 1, body
            elif words != ["json"]:
                errors.add(name, "line %d" % (index + 1), "unknown block %r" % info)
            elif re.search(r'"id"\s*:\s*"VR-', body):
                errors.add(name, "line %d" % (index + 1), "requirement in a plain json block would be dropped")
        index = end + 1


def is_text(value):
    return isinstance(value, str) and value.strip() != ""


def safe_name(value):
    if not isinstance(value, str) or not value or "\\" in value or "\0" in value:
        return False
    if value.startswith("/") or re.match(r"^[A-Za-z]:", value):
        return False
    return all(part not in ("", ".", "..") for part in value.rstrip("/").split("/"))


def closed(obj, allowed, required, where, fail):
    if not isinstance(obj, dict):
        fail("%s must be an object" % where)
        return False
    for key in sorted(set(obj) - set(allowed)):
        fail("%s has unknown field %r" % (where, key))
    missing = [key for key in required if key not in obj]
    for key in missing:
        fail("%s lacks %r" % (where, key))
    return not missing


def check_actions(name, value, errors):
    actions = {}
    fail = lambda message: errors.add(name, "actions", message)
    if not isinstance(value, list):
        fail("the actions block must be a list")
        return actions
    keys = ("name", "means", "inputs", "answers", "interface")
    for item in value:
        if not closed(item, keys, keys, "action", fail):
            continue
        label = item["name"]
        if not isinstance(label, str) or not WORD_RE.fullmatch(label.replace(".", "_")):
            fail("bad action name %r" % (label,))
            continue
        if label in actions:
            fail("duplicate action %r" % label)
        if not is_text(item["means"]):
            fail("action %s: means is empty" % label)
        if item["interface"] not in INTERFACES:
            fail("action %s: interface must be one of %s" % (label, ", ".join(INTERFACES)))
        for part in ("inputs", "answers"):
            if not isinstance(item[part], dict):
                fail("action %s: %s must be an object" % (label, part))
                item = dict(item, **{part: {}})
                continue
            for field in item[part]:
                if not FIELD_RE.fullmatch(field):
                    fail("action %s: bad field name %r" % (label, field))
                if part == "answers" and field in ("outcome", "reason"):
                    fail("action %s: answer field %r is reserved" % (label, field))
        actions[label] = item
    return actions


def check_sources(value, fail, line_counts):
    if not isinstance(value, list) or not value:
        fail("sources must be a non-empty list")
        return
    keys = ("path", "line", "kind", "says")
    for source in value:
        if not closed(source, keys, keys, "source", fail):
            continue
        path, line = source["path"], source["line"]
        if source["kind"] not in SOURCE_KINDS:
            fail("source kind %r is not one of %s" % (source["kind"], ", ".join(SOURCE_KINDS)))
        if not is_text(source["says"]):
            fail("source says is empty")
        if not safe_name(path):
            fail("source path %r must be relative to the input root, with /" % (path,))
            continue
        if path not in line_counts:
            full = os.path.join(INPUT_ROOT, path)
            if os.path.isfile(full):
                with open(full, "rb") as handle:
                    data = handle.read()
                line_counts[path] = data.count(b"\n") + (0 if data.endswith(b"\n") or not data else 1)
            else:
                line_counts[path] = None
        if line_counts[path] is None:
            fail("source %s does not exist in the input" % path)
        elif type(line) is not int or line < 1 or line > line_counts[path]:
            fail("source %s has no line %r" % (path, line))


def check_given(given, fail):
    names = []
    if not closed(given, ("files", "folders", "state"), (), "given", fail):
        return names
    files = given.get("files", [])
    folders = given.get("folders", [])
    if not isinstance(files, list) or not isinstance(folders, list):
        fail("given.files and given.folders must be lists")
        return names
    seen = set()
    for item in files:
        if not closed(item, ("name", "text", "base64", "fill", "bytes"), ("name",), "file", fail):
            continue
        label = item["name"]
        if not safe_name(label) or label.endswith("/"):
            fail("bad file name %r" % (label,))
            continue
        if label.lower() in seen:
            fail("file %r given twice" % label)
        seen.add(label.lower())
        names.append(label)
        kinds = sorted(set(item) - {"name"})
        if kinds == ["text"]:
            if not isinstance(item["text"], str):
                fail("file %s: text must be a string" % label)
        elif kinds == ["base64"]:
            try:
                base64.b64decode(item["base64"], validate=True)
            except (ValueError, TypeError):
                fail("file %s: base64 does not decode" % label)
        elif kinds == ["bytes", "fill"]:
            if not isinstance(item["fill"], str) or not item["fill"]:
                fail("file %s: fill must be a non-empty string" % label)
            if type(item["bytes"]) is not int or item["bytes"] < 0:
                fail("file %s: bytes must be a non-negative integer" % label)
        else:
            fail("file %s needs exactly one of text, base64, or fill with bytes" % label)
    for label in folders:
        if not safe_name(label):
            fail("bad folder name %r" % (label,))
    if not isinstance(given.get("state", {}), dict):
        fail("given.state must be an object")
    # A file that only a given fact describes (a scanned PDF, say) is named there.
    return names + list(given["state"]) if isinstance(given.get("state"), dict) else names


def check_input(value, earlier, fail):
    if isinstance(value, dict):
        if set(value) == {"path"}:
            # A dot-dot inside a path is allowed when the path still ends in the case's folder; the test sends it as written.
            plain = value["path"] if isinstance(value["path"], str) else ""
            inside = not plain.startswith("/") and not posixpath.normpath(plain).startswith("..")
            if value["path"] != "." and not (inside and safe_name(plain.replace("../", "").replace("./", ""))):
                fail("input path %r must stay in the case folder" % (value["path"],))
        elif set(value) == {"from"}:
            ref = value["from"]
            step, _, field = ref.partition(".") if isinstance(ref, str) else ("", "", "")
            if step not in earlier:
                fail("from %r names no earlier step" % (ref,))
            elif field not in earlier[step]["answers"] and field not in ("outcome", "reason"):
                fail("from %r names no answer field of that step" % (ref,))
        else:
            for item in value.values():
                check_input(item, earlier, fail)
    elif isinstance(value, list):
        for item in value:
            check_input(item, earlier, fail)


def check_value(observe, op, expect, given_names, fail):
    """Validate one expectation and normalise it in place."""
    if op not in OPS:
        fail("bad op %r" % (op,))
        return
    is_file = observe.startswith("file:")
    if op == "unchanged":
        if not is_file:
            fail("unchanged applies to file: only")
        elif observe[5:] not in given_names:
            fail("unchanged needs %r in given.files" % observe[5:])
        if "value" in expect:
            fail("unchanged takes no value")
        return
    if "value" not in expect:
        fail("op %s needs a value" % op)
        return
    value = expect["value"]
    if observe == "outcome":
        if op not in ("is", "is_not") or value not in ("accepted", "refused"):
            fail("outcome takes is/is_not with accepted or refused")
        return
    if observe.startswith("exists:"):
        if value in ("true", "false"):
            value = expect["value"] = value == "true"
        if op not in ("is", "is_not") or type(value) is not bool:
            fail("exists: takes is/is_not with true or false")
        return
    if observe == "reason" and op in ("length", "at_least", "at_most"):
        fail("reason does not take %s" % op)
        return
    if is_file:
        if op in ("at_least", "at_most"):
            fail("file: does not take %s" % op)
        elif op != "length" and not isinstance(value, str):
            fail("file: %s needs a string" % op)
    if op in ("contains", "not_contains") and value == "":
        fail("%s with an empty string tests nothing" % op)
    if op == "matches":
        if not isinstance(value, str):
            fail("matches needs a string")
        elif re.search(r"\(\?<?[=!]|(?<!\\)(?:\\\\)*\\[1-9]", value):
            fail("pattern is not RE2")
    if op in ("at_least", "at_most") and type(value) not in (int, float):
        fail("%s needs a number" % op)
    if op == "length" and (type(value) is not int or value < 0):
        fail("length needs a non-negative integer")


def check_case(case, actions, fail):
    keys = ("id", "title", "given", "when", "expect")
    if not closed(case, keys, keys, "case", fail):
        return
    if not is_text(case["title"]):
        fail("title is empty")
    given_names = check_given(case["given"], fail)
    steps = {}
    if not isinstance(case["when"], list) or not case["when"]:
        fail("when must be a non-empty list")
        return
    for step in case["when"]:
        if not closed(step, ("as", "action", "inputs"), ("as", "action", "inputs"), "step", fail):
            continue
        alias, action = step["as"], step["action"]
        if not isinstance(alias, str) or not WORD_RE.fullmatch(alias):
            fail("bad step name %r" % (alias,))
            continue
        if alias in steps:
            fail("step %r named twice" % alias)
        if not isinstance(action, str) or action not in actions:
            fail("action %r is not in this file's actions block" % (action,))
            steps[alias] = {"answers": {}}
            continue
        if not isinstance(step["inputs"], dict):
            fail("step %s: inputs must be an object" % alias)
        else:
            for key, value in step["inputs"].items():
                if key not in actions[action]["inputs"]:
                    fail("step %s: action %s has no input %r" % (alias, action, key))
                check_input(value, steps, fail)
        steps[alias] = actions[action]
    if not isinstance(case["expect"], list) or not case["expect"]:
        fail("expect must be a non-empty list")
        return
    for expect in case["expect"]:
        if not closed(expect, ("step", "observe", "op", "value"), ("step", "observe", "op"), "expect", fail):
            continue
        alias, observe = expect["step"], expect["observe"]
        if not isinstance(alias, str) or alias not in steps:
            fail("expect names unknown step %r" % (alias,))
            continue
        if not isinstance(observe, str):
            fail("observe must be a string")
            continue
        prefix, colon, rest = observe.partition(":")
        if colon:
            if prefix not in ("file", "exists") or not safe_name(rest):
                fail("bad observe %r" % observe)
                continue
        elif observe not in ("outcome", "reason") and observe not in steps[alias]["answers"]:
            fail("observe %r is not an answer field of step %s" % (observe, alias))
            continue
        check_value(observe, expect["op"], expect, given_names, fail)


def check_requirement(name, req, line, actions, ids, errors, line_counts):
    ident = req.get("id") if isinstance(req, dict) else None
    label = ident if isinstance(ident, str) else "line %d" % line
    fail = lambda message: errors.add(name, label, message)
    if not closed(req, ALLOWED, REQUIRED, "requirement", fail):
        return False
    if not isinstance(ident, str) or not ID_RE.fullmatch(ident):
        fail("id must be VR-<AREA>-<NNN>")
        return False
    if ident in ids:
        fail("duplicate id, first in %s" % ids[ident])
        return False
    ids[ident] = name
    for key in ("title", "statement"):
        if not is_text(req[key]):
            fail("%s is empty" % key)
    state = req["state"]
    if state not in STATES:
        fail("state must be one of %s" % ", ".join(STATES))
        return False
    check_sources(req["sources"], fail, line_counts)
    sources = req["sources"] if isinstance(req["sources"], list) else []
    if state == "current" and not any(
            isinstance(s, dict) and s.get("kind") in ("decision", "contract", "doc") for s in sources):
        fail("current needs a source that is not code")
    platforms = req["platforms"]
    if (not isinstance(platforms, list) or not platforms or any(p not in PLATFORMS for p in platforms)
            or len(set(platforms)) != len(platforms)):
        fail("platforms must be windows, macos or both")
    if state in ("disputed", "unknown"):
        if not is_text(req.get("question")):
            fail("%s needs a question" % state)
    elif "question" in req:
        fail("%s takes no question" % state)
    cases = req.get("cases", [])
    if not isinstance(cases, list):
        fail("cases must be a list")
    elif state in ("disputed", "unknown"):
        if cases:
            fail("%s takes no cases" % state)
    else:
        if not cases:
            fail("%s needs cases" % state)
        seen = set()
        for case in cases:
            cid = case.get("id") if isinstance(case, dict) else None
            where = "%s/%s" % (ident, cid)
            case_fail = lambda message, where=where: errors.add(name, where, message)
            if not isinstance(cid, str) or not CASE_RE.fullmatch(cid):
                case_fail("case id must be P<n>, N<n> or B<n>")
            elif cid in seen:
                case_fail("duplicate case id")
            else:
                seen.add(cid)
            check_case(case, actions, case_fail)
    return True


def load(product_dir):
    errors = Errors()
    requirements, all_actions, ids, line_counts = [], [], {}, {}
    names = sorted(n for n in os.listdir(product_dir) if n.endswith(".md"))
    if not names:
        errors.add(product_dir.replace("\\", "/"), None, "no subsystem files")
    for name in names:
        subsystem = name[:-3]
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", subsystem):
            errors.add(name, None, "file name must be lower case words joined by -")
        try:
            text = read_text(os.path.join(product_dir, name))
        except UnicodeDecodeError:
            errors.add(name, None, "not UTF-8")
            continue
        if "\r" in text:
            errors.add(name, None, "line endings must be LF")
            text = text.replace("\r\n", "\n")
        if text.startswith("\ufeff"):
            errors.add(name, None, "byte order mark")
            text = text[1:]
        parsed = []
        for tag, line, body in blocks(name, text, errors):
            try:
                parsed.append((tag, line, strict_json(body)))
            except ValueError as exc:
                errors.add(name, "line %d" % line, "bad JSON: %s" % exc)
        action_blocks = [value for tag, _, value in parsed if tag == "actions"]
        if len(action_blocks) != 1:
            errors.add(name, "actions", "needs exactly one actions block, found %d" % len(action_blocks))
        actions = {}
        for value in action_blocks:
            actions.update(check_actions(name, value, errors))
        all_actions.extend(dict(actions[key], subsystem=subsystem) for key in sorted(actions))
        for tag, line, value in parsed:
            if tag != "requirement":
                continue
            if check_requirement(name, value, line, actions, ids, errors, line_counts):
                requirements.append(dict(value, subsystem=subsystem, line=line))
    requirements.sort(key=lambda r: (ID_RE.fullmatch(r["id"]).group(1), ID_RE.fullmatch(r["id"]).group(2)))
    return requirements, all_actions, names, errors


def escape_cell(text):
    return " ".join(str(text).split()).replace("\\", "\\\\").replace("|", "\\|")


def index_text(requirements, names, folder):
    out = ["# Product index", "",
           "Generated by compile.py from the subsystem files. Do not edit.", ""]
    for name in names:
        link = "%s/%s" % (folder, name)
        out += ["## [%s](%s)" % (name[:-3], link), "",
                "| Requirement | Title | State |", "|---|---|---|"]
        for req in requirements:
            if req["subsystem"] == name[:-3]:
                out.append("| [%s](%s#L%d) | %s | %s |" % (
                    req["id"], link, req["line"], escape_cell(req["title"]), req["state"]))
        out.append("")
    return "\n".join(out)


def main(argv):
    if len(argv) != 2:
        print("usage: compile.py PRODUCT_DIR OUT_DIR", file=sys.stderr)
        return 2
    product_dir = os.path.abspath(argv[0])
    out_dir = os.path.abspath(argv[1])
    index_path = os.path.join(os.path.dirname(product_dir), "PRODUCT.md")
    requirements, actions, names, errors = load(product_dir)
    if errors.items:
        for item in errors.items:
            print(item, file=sys.stderr)
        print("%d error(s); no contracts written" % len(errors.items), file=sys.stderr)
        # Contracts from an earlier run must not pass for the result of this one.
        for name in OUTPUTS:
            path = os.path.join(out_dir, name)
            if os.path.isfile(path):
                os.remove(path)
        return 1
    os.makedirs(out_dir, exist_ok=True)
    bare = [{k: v for k, v in r.items() if k != "line"} for r in requirements]
    write_json(os.path.join(out_dir, "current.json"),
               {"requirements": [r for r in bare if r["state"] == "current"]})
    write_json(os.path.join(out_dir, "pending.json"),
               {"requirements": [r for r in bare if r["state"] == "pending"]})
    write_json(os.path.join(out_dir, "unresolved.json"),
               {"requirements": [r for r in bare if r["state"] in ("disputed", "unknown")]})
    write_json(os.path.join(out_dir, "actions.json"), {"actions": actions})
    write_text(index_path, index_text(requirements, names, os.path.basename(product_dir)))
    counts = ", ".join("%s %d" % (s, sum(r["state"] == s for r in requirements)) for s in STATES)
    print("%d requirements (%s), %d actions" % (len(requirements), counts, len(actions)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
