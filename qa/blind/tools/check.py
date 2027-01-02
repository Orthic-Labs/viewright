#!/usr/bin/env python3
"""check.py PRODUCT_DIR BINDINGS [WORK_DIR]: compile and generate twice, compare SHA-256.

Each run works on its own copy of PRODUCT_DIR under WORK_DIR (default ../tmp/check),
so the real PRODUCT.md is not touched. Exit 0 only if every output matches.
"""
import hashlib
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def run(script, args, seed):
    # A different hash seed each time exposes output that depends on set order.
    env = dict(os.environ, PYTHONHASHSEED=seed, PYTHONDONTWRITEBYTECODE="1")
    done = subprocess.run([sys.executable, os.path.join(HERE, script)] + args, env=env)
    if done.returncode:
        sys.exit(done.returncode)


def hashes(folder):
    found = {}
    for root, _, names in os.walk(folder):
        for name in names:
            path = os.path.join(root, name)
            with open(path, "rb") as handle:
                found[os.path.relpath(path, folder).replace("\\", "/")] = hashlib.sha256(handle.read()).hexdigest()
    return found


def once(product, bindings, folder, seed):
    if os.path.isdir(folder):
        shutil.rmtree(folder)
    copy = os.path.join(folder, "input", os.path.basename(product))
    shutil.copytree(product, copy)
    out = os.path.join(folder, "out")
    contracts = os.path.join(out, "contracts")
    run("compile.py", [copy, contracts], seed)
    shutil.copyfile(os.path.join(folder, "input", "PRODUCT.md"), os.path.join(out, "PRODUCT.md"))
    run("generate.py", [contracts, bindings, os.path.join(out, "go")], seed)
    run("generate.py", ["--pending", contracts, bindings, os.path.join(out, "go-pending")], seed)
    return hashes(out)


def main(argv):
    if len(argv) not in (2, 3):
        print("usage: check.py PRODUCT_DIR BINDINGS [WORK_DIR]", file=sys.stderr)
        return 2
    product, bindings = os.path.abspath(argv[0]), os.path.abspath(argv[1])
    work = os.path.abspath(argv[2]) if len(argv) == 3 else os.path.join(HERE, "..", "tmp", "check")
    first = once(product, bindings, os.path.join(work, "run1"), "1")
    second = once(product, bindings, os.path.join(work, "run2"), "2")
    different = 0
    for name in sorted(set(first) | set(second)):
        same = first.get(name) == second.get(name)
        different += not same
        print("%s  %s%s" % (first.get(name, "-" * 64), name, "" if same else "  DIFFERS: %s" % second.get(name)))
    print("%d outputs, %d differ" % (len(set(first) | set(second)), different))
    return 1 if different else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
