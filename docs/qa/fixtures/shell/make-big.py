"""Usage: python3 make-big.py <test folder>/docs/big
Writes file-0000.md to file-4999.md, then the self link `loop` that points at the folder itself."""
import os, pathlib, subprocess, sys
big = pathlib.Path(sys.argv[1]).resolve()
big.mkdir(parents=True, exist_ok=True)
for i in range(5000):
    (big / f"file-{i:04}.md").write_bytes(f"# File {i}\n".encode())
if os.name == "nt":
    subprocess.run(["cmd", "/c", "mklink", "/J", str(big / "loop"), str(big)], check=True, timeout=30)
else:
    os.symlink(".", big / "loop")
