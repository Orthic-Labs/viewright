#!/usr/bin/env python3
"""generate.py [--pending] CONTRACTS BINDINGS OUT_DIR: contracts + bindings -> Go tests.

The contract alone says what is expected; a binding (BINDINGS.md) only says how to
reach the product. Any error is printed and nothing is written. Deterministic.
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SUPPORT = ("runtime_test.go", "http_runner.mjs")
TRANSFORMS = ("base64_encode", "base64_decode", "hex_encode", "hex_decode", "json_parse",
              "join_case", "relative_case", "count", "sum", "exists")
REFS = ("$input", "$call", "$kept", "$dir", "$path", "$profile", "$state", "$concat", "$flag", "$file")
PRODUCT_VIAS = ("engine", "cli", "http")
DISK = {"write": ("content",), "append": ("content",), "delete": (), "rename": ("to",), "mkdir": (),
        "symlink": ("to",)}
EXPECTING = ("expect", "expected", "expects", "value", "op", "assert", "equals", "is", "is_not",
             "contains", "not_contains", "matches", "at_least", "at_most", "length", "unchanged",
             "result", "default", "map", "replace", "outcome", "accepted", "refused", "accepted_exit")
CALL_KEYS = {
    "engine": ("call", "args"),
    "cli": ("argv", "stdin", "cwd"),
    "http": ("module", "export", "style", "method", "url", "headers", "body", "bindings", "params",
             "refusal_status"),
    "write": ("path", "content"),
    "disk": ("do", "path", "to", "content", "encoding"),
}
CALL_NEEDS = {"engine": ("call",), "cli": ("argv",), "http": ("module", "export", "style", "method", "url"),
              "write": ("path", "content"), "disk": ("do", "path")}


def strict_json(text):
    def pairs(items):
        seen = {}
        for key, value in items:
            if key in seen:
                raise ValueError("duplicate key %r" % key)
            seen[key] = value
        return seen

    return json.loads(text, object_pairs_hook=pairs)


def read_json(path):
    with open(path, "rb") as handle:
        return strict_json(handle.read().decode("utf-8-sig"))


class Binding:
    """One validated subsystem binding."""

    def __init__(self, name, data, actions, errors):
        self.name, self.errors = name, errors
        self.actions, self.state, self.cases, self.env = {}, {}, {}, {}
        top = ("env", "harness_codes", "harness_exit", "state", "actions", "cases")
        if not self.closed(data, top, (), "binding"):
            return
        self.codes = data.get("harness_codes")
        self.exits = data.get("harness_exit")
        if self.codes is not None and not (isinstance(self.codes, list) and all(isinstance(c, str) for c in self.codes)):
            self.fail("harness_codes must be a list of strings")
        if self.exits is not None and not (isinstance(self.exits, list) and all(type(c) is int and c != 0 for c in self.exits)):
            self.fail("harness_exit must be a list of non-zero integers")
        for part in ("env", "state", "actions", "cases"):
            if not isinstance(data.get(part, {}), dict):
                self.fail("%s must be an object" % part)
                return
        self.env = data.get("env", {})
        for key, value in self.env.items():
            self.template(value, "env " + key, refs=("$dir", "$path", "$profile", "$concat"))
        for key, item in data.get("state", {}).items():
            self.check_state(key, item)
        self.actions = self.check_actions(data.get("actions", {}), actions, "")
        for key, item in data.get("cases", {}).items():
            where = "case " + key
            if not self.closed(item, ("constraint", "actions"), (), where):
                continue
            if len(item) != 1:
                self.fail("%s: exactly one of constraint or actions" % where)
            elif "constraint" in item:
                self.constraint(item["constraint"], where)
                self.cases[key] = item
            elif not isinstance(item["actions"], dict) or not item["actions"]:
                self.fail("%s: actions must be a non-empty object" % where)
            else:
                self.cases[key] = {"actions": self.check_actions(item["actions"], actions, where + " ")}

    def check_actions(self, items, actions, prefix):
        checked = {}
        for key, item in items.items():
            if key not in actions:
                self.fail("%saction %r is not an action of this subsystem" % (prefix, key))
                continue
            bound = self.check_action(prefix + "action " + key, item, actions[key])
            if bound is not None:
                checked[key] = bound
        return checked

    def fail(self, message):
        self.errors.append("%s: %s" % (self.name, message))

    def closed(self, obj, allowed, required, where):
        if not isinstance(obj, dict):
            self.fail("%s must be an object" % where)
            return False
        good = True
        for key in sorted(set(obj) - set(allowed)):
            good = False
            if key in EXPECTING:
                self.fail("%s: %r: a binding can never hold an expected value" % (where, key))
            else:
                self.fail("%s: unknown field %r" % (where, key))
        for key in required:
            if key not in obj:
                good = False
                self.fail("%s lacks %r" % (where, key))
        return good

    def constraint(self, text, where):
        if not isinstance(text, str) or not text.strip():
            self.fail("%s: constraint must state the technical reason" % where)

    def transforms(self, value, where):
        if not isinstance(value, list):
            self.fail("%s: transform must be a list" % where)
            return
        for item in value:
            if isinstance(item, dict):
                if set(item) not in ({"pointer"}, {"each"}) or not self.is_pointer(*item.values()):
                    self.fail("%s: bad transform %r" % (where, item))
            elif item not in TRANSFORMS:
                self.fail("%s: unknown transform %r" % (where, item))

    @staticmethod
    def is_pointer(value):
        return isinstance(value, str) and (value == "" or value.startswith("/"))

    def template(self, value, where, refs=REFS, inputs=(), calls=(), used=None, in_list=False):
        """Check the references inside a value sent to the product."""
        again = lambda item, listed=False: self.template(item, where, refs, inputs, calls, used, listed)
        if isinstance(value, list):
            for item in value:
                again(item, True)
            return
        if not isinstance(value, dict):
            return
        marks = [key for key in value if key.startswith("$")]
        if not marks:
            for item in value.values():
                again(item)
            return
        mark = marks[0]
        if len(marks) != 1 or mark not in refs:
            self.fail("%s: reference %s is not allowed here" % (where, ", ".join(marks)))
            return
        extra = {"$input": ("optional", "transform"), "$call": ("pointer", "transform"),
                 "$kept": ("transform",), "$state": ("transform",), "$flag": ("then",),
                 "$dir": ("transform",), "$path": ("transform",), "$profile": ("transform",),
                 "$file": ("transform",)}.get(mark, ())
        if not self.closed(value, (mark,) + extra, (), where):
            return
        target = value[mark]
        if mark in ("$input", "$flag"):
            if target not in inputs:
                self.fail("%s: %r is not an input of this action" % (where, target))
            elif used is not None:
                used.add(target)
        if mark == "$call" and target not in calls:
            self.fail("%s: $call %r names no earlier call" % (where, target))
        if mark == "$call" and not self.is_pointer(value.get("pointer", "")):
            self.fail("%s: bad pointer" % where)
        if mark in ("$path", "$profile") and (
                not isinstance(target, str) or target.startswith(("/", "\\")) or ":" in target
                or ".." in target.split("/")):
            self.fail("%s: %s must be a relative name" % (where, mark))
        if mark in ("$dir", "$state") and target is not True:
            self.fail("%s: write %s as true" % (where, mark))
        if mark == "$kept" and used is not None:
            used.add(("kept", target))
        if mark == "$state" and used is not None:
            used.add("$state")
        if mark == "$flag":
            if not in_list or not isinstance(value.get("then"), list):
                self.fail("%s: $flag is a list item with a then list" % where)
            else:
                again(value["then"])
        if mark == "$concat":
            again(target, True)
        if mark == "$file":
            if not isinstance(target, dict) or not any(k.startswith("$") for k in target):
                self.fail("%s: $file takes a path reference such as {\"$path\": name}" % where)
            else:
                paths = tuple(r for r in ("$path", "$input", "$kept", "$call", "$concat") if r in refs)
                self.template(target, where, paths, inputs, calls, used)
        if "transform" in value:
            self.transforms(value["transform"], where)

    def observation(self, item, where, inputs, calls):
        if not self.closed(item, ("call", "pointer", "file", "transform"), (), where):
            return
        if ("call" in item) == ("file" in item):
            self.fail("%s: observe exactly one of call or file" % where)
        elif "call" in item:
            if item["call"] not in calls:
                self.fail("%s: unknown call %r" % (where, item["call"]))
            if not self.is_pointer(item.get("pointer", "")):
                self.fail("%s: bad pointer" % where)
        else:
            path = item["file"]
            if not isinstance(path, dict) or not any(k.startswith("$") for k in path):
                self.fail("%s: file must be a reference such as {\"$profile\": name}" % where)
            if "pointer" in item:
                self.fail("%s: use {\"pointer\"} after json_parse for a file" % where)
            self.template(path, where, inputs=inputs, calls=calls,
                          refs=("$input", "$call", "$kept", "$path", "$profile", "$concat", "$dir"))
        self.transforms(item.get("transform", []), where)

    def check_calls(self, items, where, refs, inputs, used):
        names = []
        if not isinstance(items, list):
            self.fail("%s: calls must be a list" % where)
            return names
        for item in items:
            if not isinstance(item, dict) or item.get("via") not in CALL_KEYS:
                self.fail("%s: via must be one of %s" % (where, ", ".join(sorted(CALL_KEYS))))
                continue
            via, alias = item["via"], item.get("as")
            label = "%s call %s" % (where, alias)
            common = ("as", "via", "may_refuse", "keep", "reason_from")
            if not self.closed(item, common + CALL_KEYS[via], ("as", "via") + CALL_NEEDS[via], label):
                continue
            if not isinstance(alias, str) or not alias or alias in names:
                self.fail("%s: each call needs its own name" % label)
                continue
            for key in CALL_KEYS[via]:
                if key in ("args", "argv", "stdin", "cwd", "url", "headers", "body", "bindings",
                           "params", "path", "to", "content") and key in item:
                    self.template(item[key], label + " " + key, refs, inputs, tuple(names), used)
            if via == "engine" and self.codes is None:
                self.fail("harness_codes must be declared (the reply codes that mean the request itself was wrong)")
            if via == "cli":
                if self.exits is None:
                    self.fail("harness_exit must be declared (the exit codes that mean the arguments were wrong)")
                argv = item["argv"]
                if not isinstance(argv, list) and not (
                        isinstance(argv, dict) and any(k in ("$input", "$kept", "$call", "$state") for k in argv)):
                    self.fail("%s: argv must be a list or one reference that gives a list" % label)
            if via == "http":
                if item["style"] not in ("pages", "worker"):
                    self.fail("%s: style is pages or worker" % label)
                module = item["module"]
                if not isinstance(module, str) or module.startswith("/") or ".." in module.split("/") or ":" in module:
                    self.fail("%s: module is relative to BLIND_INPUT" % label)
                for key in ("headers", "bindings"):
                    if key in item and not isinstance(item[key], dict):
                        self.fail("%s: %s must be an object" % (label, key))
                if any(type(s) is not int or s < 500 or s > 599 for s in item.get("refusal_status", [])):
                    self.fail("%s: refusal_status lists only 5xx answers that are refusals; 4xx already are" % label)
            if via == "write":
                path = item["path"]
                if not isinstance(path, dict) or set(path) != {"$profile"}:
                    self.fail("%s: write goes into the profile only: {\"$profile\": name}" % label)
            if via == "disk":
                do = item["do"]
                if not isinstance(do, str) or do not in DISK:
                    self.fail("%s: do is one of %s" % (label, ", ".join(sorted(DISK))))
                else:
                    for key in ("to", "content"):
                        if (key in item) != (key in DISK[do]):
                            self.fail("%s: %s %s %r" % (label, do, "needs" if key in DISK[do] else "takes no", key))
                    if "encoding" in item and (item["encoding"] != "base64" or "content" not in DISK[do]):
                        self.fail("%s: encoding is base64, and only with content" % label)
            if not all(self.is_pointer(p) for p in item.get("reason_from", [])):
                self.fail("%s: reason_from is a list of pointers into the reply" % label)
            if not isinstance(item.get("may_refuse", False), bool):
                self.fail("%s: may_refuse is true or false" % label)
            names.append(alias)
            keep = item.get("keep", {})
            if not isinstance(keep, dict):
                self.fail("%s: keep must be an object" % label)
                continue
            for name, observed in keep.items():
                self.observation(observed, "%s keep %s" % (label, name), inputs, tuple(names))
        return names

    def check_state(self, key, item):
        where = "state " + key
        if not self.closed(item, ("calls", "env", "values", "constraint"), (), where):
            return
        if "constraint" in item:
            if len(item) != 1:
                self.fail("%s: constraint stands alone" % where)
            self.constraint(item["constraint"], where)
            self.state[key] = item
            return
        used = set()
        refs = tuple(r for r in REFS if r not in ("$input", "$flag"))
        if "calls" in item:
            self.check_calls(item["calls"], where, refs, (), used)
            if any(isinstance(c, dict) and c.get("via") != "write" and c.get("may_refuse") for c in item["calls"]):
                self.fail("%s: a setup call cannot be refused" % where)
        env = item.get("env", {})
        if not isinstance(env, dict):
            self.fail("%s: env must be an object" % where)
            env = {}
        for name, value in env.items():
            self.template(value, "%s env %s" % (where, name), ("$dir", "$path", "$profile", "$state", "$concat"),
                          used=used)
        if "calls" not in item and not env:
            self.fail("%s: needs calls, env or constraint" % where)
        if '"transform"' in json.dumps(env):
            self.fail("%s: env takes the state value as it is, without transform" % where)
        if "values" in item and (not isinstance(item["values"], list) or not item["values"]):
            self.fail("%s: values is the list of state values these calls set up" % where)
        if "values" not in item and "$state" not in used:
            self.fail("%s: use {\"$state\": true}, or list the values it sets up" % where)
        # env is read when a process starts, before any state call, so it sees the value directly.
        self.state[key] = dict(item, used=used)

    def check_action(self, where, item, action):
        """The checked binding of one action, or None."""
        if not self.closed(item, ("calls", "observe", "constraint"), (), where):
            return
        if "constraint" in item:
            if len(item) != 1:
                self.fail("%s: constraint stands alone" % where)
            self.constraint(item["constraint"], where)
            return item
        if "calls" not in item:
            self.fail("%s: needs calls or constraint" % where)
            return
        inputs = tuple(action["inputs"])
        used = set()
        names = self.check_calls(item["calls"], where, tuple(r for r in REFS if r != "$state"), inputs, used)
        if any(isinstance(c, dict) and c.get("via") == "write" for c in item["calls"] or []):
            self.fail("%s: write is for state set-up; an action must use the product" % where)
        observe = item.get("observe", {})
        if not isinstance(observe, dict):
            self.fail("%s: observe must be an object" % where)
            return
        for field, observed in observe.items():
            label = "%s observe %s" % (where, field)
            if field not in action["answers"]:
                self.fail("%s: not an answer field of this action" % label)
            elif isinstance(observed, dict) and "constraint" in observed:
                if len(observed) != 1:
                    self.fail("%s: constraint stands alone" % label)
                self.constraint(observed["constraint"], label)
            else:
                self.observation(observed, label, inputs, tuple(names))
        return dict(item, used=used)


def load_bindings(folder, actions, errors):
    bindings = {}
    for name in sorted(os.listdir(folder)):
        if not name.endswith(".json"):
            continue
        subsystem = name[:-5]
        if subsystem not in actions:
            errors.append("%s: no subsystem of that name has actions" % name)
            continue
        try:
            data = read_json(os.path.join(folder, name))
        except ValueError as exc:
            errors.append("%s: bad JSON: %s" % (name, exc))
            continue
        bindings[subsystem] = Binding(name, data, actions[subsystem], errors)
    return bindings


def from_refs(value):
    if isinstance(value, dict):
        if set(value) == {"from"}:
            yield value["from"]
        elif set(value) != {"path"}:
            for item in value.values():
                yield from from_refs(item)
    elif isinstance(value, list):
        for item in value:
            yield from from_refs(item)


def with_codes(calls, binding):
    out = []
    for call in calls:
        if call["via"] == "engine":
            call = dict(call, harness_codes=binding.codes)
        elif call["via"] == "cli":
            call = dict(call, harness_exit=binding.exits)
        out.append(call)
    return out


def resolve_state_env(value, state):
    """Put a state value into an env template at generation time."""
    if isinstance(value, dict):
        if "$state" in value and "transform" not in value:
            return state if isinstance(state, str) else json.dumps(state)
        return {k: resolve_state_env(v, state) for k, v in value.items()}
    if isinstance(value, list):
        return [resolve_state_env(v, state) for v in value]
    return value


def bind_case(req, case, binding):
    """The runnable form of one case, with every reason it cannot run."""
    unbound = []
    note = lambda text: unbound.append(text) if text not in unbound else None
    out = {
        "contract": req["id"], "case": case["id"],
        "kind": {"P": "positive", "N": "negative", "B": "boundary"}[case["id"][0]],
        "platforms": req["platforms"],
        "sources": ["%s:%d" % (s["path"], s["line"]) for s in req["sources"]],
        "given": {"files": case["given"].get("files", []), "folders": case["given"].get("folders", [])},
        "env": {}, "state": [], "steps": [], "expect": case["expect"], "unbound": unbound,
    }
    if binding is None:
        note("no binding file for %s" % req["subsystem"])
        return out
    own = binding.cases.get("%s/%s" % (req["id"], case["id"]), {})
    if "constraint" in own:
        note("constraint: " + own["constraint"])
        return out
    actions = dict(binding.actions, **own.get("actions", {}))
    out["env"] = dict(binding.env)
    kept = set()

    def take(calls, used, where):
        for call in calls:
            kept.update(call.get("keep", {}))
        for item in sorted(u[1] for u in used if isinstance(u, tuple)):
            if item not in kept:
                note("%s: nothing earlier in this case keeps %r" % (where, item))

    for key, value in case["given"].get("state", {}).items():
        item = binding.state.get(key)
        if item is None:
            note("state %r is not bound" % key)
        elif "constraint" in item:
            note("state %r: constraint: %s" % (key, item["constraint"]))
        elif "values" in item and json.dumps(value, sort_keys=True) not in [
                json.dumps(v, sort_keys=True) for v in item["values"]]:
            note("state %r: the binding does not set up the value %s" % (key, json.dumps(value)))
        else:
            for name, template in item.get("env", {}).items():
                out["env"][name] = resolve_state_env(template, value)
            take(item.get("calls", []), item["used"], "state " + key)
            out["state"].append({"key": key, "value": value,
                                 "calls": with_codes(item.get("calls", []), binding)})
    observed = {}
    silent = set()
    for index, step in enumerate(case["when"]):
        alias, name = step["as"], step["action"]
        item = actions.get(name)
        judged = any(e["step"] == alias and e["observe"] in ("outcome", "reason") for e in case["expect"])
        made = {"as": alias, "inputs": step["inputs"], "calls": [], "observe": {},
                "must_accept": not judged and index != len(case["when"]) - 1}
        out["steps"].append(made)
        observed[alias] = set()
        if item is None:
            note("action %r is not bound" % name)
            continue
        if "constraint" in item:
            note("action %r: constraint: %s" % (name, item["constraint"]))
            continue
        for key in step["inputs"]:
            if key not in item["used"]:
                note("action %r does not send the input %r" % (name, key))
        # A required reference to an input the case leaves out cannot be filled.
        for key in required_inputs([item["calls"], item.get("observe", {})]):
            if key not in step["inputs"]:
                note("action %r needs the input %r, which step %s does not give" % (name, key, alias))
        # Without a call to the product nothing was accepted or refused.
        if not any(c["via"] in PRODUCT_VIAS for c in item["calls"]):
            silent.add(alias)
            if any(e["step"] == alias and e["observe"] in ("outcome", "reason") for e in case["expect"]):
                note("action %r makes no call to the product, so it has no outcome or reason" % name)
        for ref in from_refs(step["inputs"]):
            source, _, field = ref.partition(".")
            if field in ("outcome", "reason") and source in silent:
                note("step %s uses %s, but that step calls nothing" % (alias, ref))
            if field not in ("outcome", "reason") and field not in observed.get(source, ()):
                note("step %s uses %s, which is not observed" % (alias, ref))
        made["calls"] = with_codes(item["calls"], binding)
        made["observe"] = {f: o for f, o in item.get("observe", {}).items() if "constraint" not in o}
        observed[alias] = set(made["observe"])
        take(item["calls"], item["used"], "action " + name)
        for expect in case["expect"]:
            field = expect["observe"]
            if expect["step"] != alias or ":" in field or field in ("outcome", "reason"):
                continue
            if field not in made["observe"]:
                why = item.get("observe", {}).get(field, {}).get("constraint")
                note("action %r: field %r %s" % (name, field, "constraint: " + why if why else "is not observed"))
    return out


def required_inputs(value):
    if isinstance(value, dict):
        if "$input" in value and not value.get("optional"):
            yield value["$input"]
        for item in value.values():
            for name in required_inputs(item):
                # Inside {"$flag": x} the input x is known to be given.
                if name != value.get("$flag"):
                    yield name
    elif isinstance(value, list):
        for item in value:
            yield from required_inputs(item)


def go_file(requirements, cases):
    out = ["// Code generated by generate.py. DO NOT EDIT.", "", "package blind", "", 'import "testing"']
    for req in requirements:
        out += ["", "func Test%s(t *testing.T) {" % req["id"].replace("-", "_")]
        for case in cases[req["id"]]:
            # A Go raw string cannot hold a backquote; JSON can spell it as an escape.
            text = json.dumps(case, indent=1, sort_keys=True, ensure_ascii=True).replace("`", "\\u0060")
            out += ["\tt.Run(%s, func(t *testing.T) {" % json.dumps(case["case"]),
                    "\t\trunCase(t, `%s`)" % text,
                    "\t})"]
        out.append("}")
    return "\n".join(out) + "\n"


def write_text(path, text):
    with open(path, "wb") as handle:
        handle.write(text.encode("utf-8"))


def clear(folder):
    """Remove what an earlier run generated here, and nothing else."""
    if not os.path.isdir(folder):
        return
    for name in sorted(os.listdir(folder)):
        path = os.path.join(folder, name)
        ours = name in ("go.mod", "unbound.json")
        if not ours and name.endswith((".go", ".mjs")):
            with open(path, "rb") as handle:
                ours = handle.read().startswith(b"// Code generated by generate.py.")
        if ours:
            os.remove(path)


def main(argv):
    pending = "--pending" in argv
    argv = [a for a in argv if a != "--pending"]
    if len(argv) != 3:
        print("usage: generate.py [--pending] CONTRACTS BINDINGS OUT_DIR", file=sys.stderr)
        return 2
    contracts, folder, out_dir = argv
    wanted = "pending" if pending else "current"
    requirements = read_json(os.path.join(contracts, wanted + ".json"))["requirements"]
    actions = {}
    for action in read_json(os.path.join(contracts, "actions.json"))["actions"]:
        actions.setdefault(action["subsystem"], {})[action["name"]] = action
    errors = []
    bindings = load_bindings(folder, actions, errors)
    every = {}
    for name in ("current", "pending"):
        for req in read_json(os.path.join(contracts, name + ".json"))["requirements"]:
            for c in req["cases"]:
                every["%s/%s" % (req["id"], c["id"])] = (req["subsystem"], {s["action"] for s in c["when"]})
    for subsystem, binding in bindings.items():
        for key, own in binding.cases.items():
            if key not in every or every[key][0] != subsystem:
                errors.append("%s: case %s does not exist in this subsystem" % (binding.name, key))
                continue
            for action in sorted(set(own.get("actions", {})) - every[key][1]):
                errors.append("%s: case %s does not use action %r" % (binding.name, key, action))
    clear(out_dir)
    if errors:
        for item in errors:
            print(item, file=sys.stderr)
        print("%d error(s); no tests written" % len(errors), file=sys.stderr)
        return 1
    cases, unbound, areas = {}, [], {}
    for req in requirements:
        cases[req["id"]] = [bind_case(req, c, bindings.get(req["subsystem"])) for c in req["cases"]]
        for case in cases[req["id"]]:
            if case["unbound"]:
                unbound.append({"contract": req["id"], "case": case["case"], "reasons": case["unbound"]})
        areas.setdefault(req["id"].split("-")[1].lower(), []).append(req)
    os.makedirs(out_dir, exist_ok=True)
    write_text(os.path.join(out_dir, "go.mod"), "module blind\n\ngo 1.21\n")
    for name in SUPPORT:
        with open(os.path.join(HERE, name), "rb") as handle:
            write_text(os.path.join(out_dir, name), handle.read().decode("utf-8").replace("\r\n", "\n"))
    for area in sorted(areas):
        write_text(os.path.join(out_dir, "%s_contracts_test.go" % area), go_file(areas[area], cases))
    write_text(os.path.join(out_dir, "unbound.json"),
               json.dumps(unbound, indent=2, sort_keys=True, ensure_ascii=False) + "\n")
    total = sum(len(v) for v in cases.values())
    print("%s: %d contracts, %d cases, %d unbound" % (wanted, len(requirements), total, len(unbound)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
