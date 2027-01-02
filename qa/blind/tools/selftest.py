#!/usr/bin/env python3
"""Runs the four tools on a made-up product, good and negative inputs. No go build, no go test."""
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.join(HERE, "..", "tools")
os.chdir(HERE)
shutil.rmtree("selftest", ignore_errors=True)
os.makedirs("selftest")
os.chdir("selftest")


def req(ident, title, cases, state="current", kind="doc", line=1, **extra):
    return dict({"id": ident, "title": title, "state": state, "statement": "The app " + title,
                 "sources": [{"path": "PRODUCT.md", "line": line, "kind": kind, "says": "made up"}],
                 "platforms": ["windows", "macos"], "cases": cases}, **extra)


def case(ident, when, expect, **given):
    return {"id": ident, "title": "made up " + ident, "given": given, "when": when, "expect": expect}


def step(alias, action, **inputs):
    return {"as": alias, "action": action, "inputs": inputs}


def exp(alias, observe, op, *value):
    item = {"step": alias, "observe": observe, "op": op}
    if value:
        item["value"] = value[0]
    return item


def act(name, interface, inputs, answers):
    return {"name": name, "means": name, "inputs": {k: k for k in inputs},
            "answers": {k: k for k in answers}, "interface": interface}


def text(path, value):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(value)


def product(path, actions, reqs):
    out = "# Made up\n\n```json actions\n%s\n```\n" % json.dumps(actions, indent=1)
    for item in reqs:
        out += "\n```json requirement\n%s\n```\n" % json.dumps(item, indent=1)
    text(path, out)


read = step("r", "read", path={"path": "a.txt"})
product("good/product/alpha.md",
        [act("read", "service", ["path"], ["text", "size"]), act("save", "service", ["path", "text", "force"], []),
         act("hidden", "window", [], ["title"])],
        [req("VR-SAVE-001", "reads", [
            case("P1", [read], [exp("r", "outcome", "is", "accepted"), exp("r", "text", "is", "hi `x`"),
                                exp("r", "file:a.txt", "unchanged")], files=[{"name": "a.txt", "text": "hi `x`"}]),
            case("N1", [read], [exp("r", "outcome", "is", "refused"), exp("r", "exists:a.txt", "is", "false")]),
            case("B1", [read, step("s", "save", path={"path": "b"}, text={"from": "r.text"}, force=True)],
                 [exp("s", "file:b", "length", 3)], files=[{"name": "a.txt", "fill": "x", "bytes": 3}],
                 state={"readonly": False})]),
         req("VR-SAVE-002", "shows a title", [case("P1", [step("h", "hidden")], [exp("h", "title", "contains", "a")])]),
         req("VR-SAVE-003", "later", [case("P1", [read], [exp("r", "size", "at_least", 1)])], state="pending"),
         req("VR-SAVE-004", "open point", [], state="disputed", question="Which?")])
product("good/product/site.md", [act("get", "http", ["q"], ["status", "echo"])],
        [req("VR-WEB-001", "gets", [case("P1", [step("g", "get", q="1")],
                                         [exp("g", "status", "is", 200), exp("g", "echo", "is", "1")])])])
text("good/bindings/alpha.json", json.dumps({
    "harness_codes": ["unknown_call"],
    "state": {"readonly": {"values": [False], "env": {"MADE_UP": "0"}}},
    "actions": {
        "read": {"calls": [{"as": "c", "via": "engine", "call": "read", "args": {"path": {"$input": "path"}}}],
                 "observe": {"text": {"call": "c", "pointer": "/b64", "transform": ["base64_decode"]}}},
        "save": {"calls": [{"as": "c", "via": "engine", "call": "write", "args": {
            "path": {"$input": "path"}, "text": {"$input": "text"}, "force": {"$input": "force", "optional": True}}}]},
        "hidden": {"constraint": "only a window shows the title"}}}, indent=1))
text("good/bindings/site.json", json.dumps({"actions": {"get": {
    "calls": [{"as": "h", "via": "http", "module": "fn.ts", "export": "onRequestGet", "style": "pages",
               "method": "GET", "url": {"$concat": ["https://x.invalid/?q=", {"$input": "q"}]}}],
    "observe": {"status": {"call": "h", "pointer": "/status"}, "echo": {"call": "h", "pointer": "/json/q"}}}}},
    indent=1))

look = step("l", "look")
runs = step("c", "run", args=["count", {"path": "a"}])
given_a = [{"name": "a", "text": "x"}]
product("good/product/beta.md",
        [act("look", "internal", [], ["there"]), act("run", "cli", ["args"], ["total", "names"]),
         act("touch", "service", ["path"], ["data"])],
        [req("VR-BETA-001", "extensions", [
            case("P1", [look], [exp("l", "there", "is", True)], files=given_a, state={"ready": True}),
            case("P2", [runs], [exp("c", "total", "is", 3), exp("c", "names", "is", ["p", "q"])]),
            case("P3", [step("t", "touch", path={"path": "a"})], [exp("t", "data", "is", "eHk=")], files=given_a),
            case("P4", [look], [exp("l", "there", "is", False)], state={"moved": True}),
            case("P5", [runs], [exp("c", "total", "is", 1)]),
            case("N1", [look], [exp("l", "outcome", "is", "accepted")])])])


def disk(alias, do, path, **more):
    return dict({"as": alias, "via": "disk", "do": do, "path": {"$path": path}}, **more)


def cli(pointer):
    return {"calls": [{"as": "c", "via": "cli", "argv": {"$input": "args"}}],
            "observe": {"total": {"call": "c", "pointer": pointer, "transform": [{"each": "/n"}, "sum"]},
                        "names": {"call": "c", "pointer": pointer, "transform": [{"each": "/name"}]}}}


text("good/bindings/beta.json", json.dumps({
    "harness_codes": [], "harness_exit": [],
    "state": {
        "ready": {"values": [True], "calls": []},
        "moved": {"values": [True], "calls": [
            disk("m", "mkdir", "d"), disk("w", "write", "d/f", content="eA==", encoding="base64"),
            disk("r", "rename", "d/f", to={"$path": "d/g"}), disk("s", "symlink", "d/link", to={"$path": "d/g"}),
            disk("x", "delete", "d/g")]}},
    "actions": {
        "look": {"calls": [], "observe": {"there": {"file": {"$path": "a"}, "transform": ["exists"]}}},
        "run": cli("/json/items"),
        "touch": {"calls": [
            {"as": "w", "via": "disk", "do": "append", "path": {"$input": "path"}, "content": "y"},
            {"as": "c", "via": "engine", "call": "put",
             "args": {"data": {"$file": {"$input": "path"}, "transform": ["base64_encode"]}}}],
            "observe": {"data": {"call": "c", "pointer": "/data"}}}},
    "cases": {"VR-BETA-001/P5": {"actions": {"run": cli("/json/other")}}}}, indent=1))
text("badbind2/beta.json", json.dumps({
    "state": {"ready": {"calls": []}},
    "actions": {"look": {"calls": [disk("x", "chmod", "a")]}},
    "cases": {"VR-BETA-001/P1": {"actions": {"run": {"calls": []}}}}}))

missing = req("VR-BAD-003", "gone", [], state="unknown", question="?")
missing["sources"][0]["path"] = "nope.md"
dup = req("VR-BAD-002", "dup", [], state="unknown", question="?")
product("bad/product/alpha.md", [act("read", "service", ["path"], ["text"])], [
    req("VR-BAD-001", "bad op", [case("P1", [step("r", "read", path="x")], [exp("r", "text", "equals", "y")])]),
    dup, dup, missing,
    req("VR-BAD-004", "no such line", [], state="unknown", question="?", line=99999),
    req("VR-BAD-005", "code only", [case("P1", [step("r", "read", path="x")],
                                         [exp("r", "outcome", "is", "accepted")])], kind="code"),
    req("VR-BAD-006", "expects nothing", [case("P1", [step("r", "read", path="x")], [])])])
text("badbind/alpha.json", json.dumps({"harness_codes": [], "actions": {
    "read": {"expected": "hi", "calls": []},
    "hidden": {"calls": [{"as": "c", "via": "engine", "call": "t"}], "observe": {"title": {"value": "a"}}}}}))

failed = []


def tool(label, args, code, *words):
    done = subprocess.run([sys.executable, "-B", os.path.join(TOOLS, args[0])] + args[1:],
                          capture_output=True, text=True)
    output = done.stdout + done.stderr
    print("--- %s (exit %d)\n%s" % (label, done.returncode, output))
    if done.returncode != code or any(word not in output for word in words):
        failed.append(label)


tool("compile good", ["compile.py", "good/product", "good/contracts"], 0, "6 requirements")
tool("generate good", ["generate.py", "good/contracts", "good/bindings", "good/go"], 0, "4 contracts, 11 cases, 2 unbound")
with open("good/go/unbound.json", encoding="utf-8") as handle:
    held = {"%s/%s" % (u["contract"], u["case"]): " ".join(u["reasons"]) for u in json.load(handle)}
if "makes no call" not in held.get("VR-BETA-001/N1", "") or "VR-SAVE-002/P1" not in held:
    failed.append("unbound reasons: %s" % held)
with open("good/go/beta_contracts_test.go", encoding="utf-8") as handle:
    made = handle.read()
for word in ('"via": "disk"', '"each": "/n"', '"sum"', '"$file"', '"$input": "args"', "/json/other"):
    if word not in made:
        failed.append("beta tests lack " + word)
with open("good/go/runtime_test.go", encoding="utf-8") as handle:
    if "HOLD (unbound)" not in handle.read():
        failed.append("unbound is not a skip")
tool("bad extensions", ["generate.py", "good/contracts", "badbind2", "badbind2-go"], 1,
     "or list the values", "do is one of", "does not use action")
tool("generate pending", ["generate.py", "--pending", "good/contracts", "good/bindings", "good/go-pending"], 0, "1 unbound")
os.makedirs("stale")
shutil.copy("good/contracts/current.json", "stale/current.json")
tool("compile bad", ["compile.py", "bad/product", "stale"], 1, "bad op 'equals'", "duplicate id",
     "nope.md does not exist", "no line 99999", "needs a source that is not code", "expect must be a non-empty list")
if os.listdir("stale"):
    failed.append("stale contracts kept")
tool("bad binding", ["generate.py", "good/contracts", "badbind", "badbind-go"], 1, "can never hold an expected value")
tool("check twice", ["check.py", "good/product", "good/bindings", "check"], 0, "0 differ")
if shutil.which("gofmt"):
    done = subprocess.run(["gofmt", "-l", "good/go", "good/go-pending"], capture_output=True, text=True)
    if done.returncode or done.stdout.strip():
        failed.append("gofmt: " + done.stdout + done.stderr)
print("FAILED: %s" % failed if failed else "all checks passed")
sys.exit(1 if failed else 0)
