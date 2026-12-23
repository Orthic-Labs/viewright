"""Usage: python3 make-large-text.py <folder>/large.txt
Writes 4,000,000 bytes: 80,000 lines of 50 bytes."""
import pathlib, sys
data = b"".join(f"line {i:06} ".encode().ljust(49, b"x") + b"\n" for i in range(80000))
pathlib.Path(sys.argv[1]).write_bytes(data)
