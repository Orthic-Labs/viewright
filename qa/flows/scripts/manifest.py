"""Puts the generated part into journeys.toml, between two marker lines.  usage: manifest.py journeys.toml PART"""
import pathlib
import sys

whole, part = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
START = "# user flows: start (flowkit generate writes this part)\n"
END = "# user flows: end\n"
old = whole.read_text("utf8")
if START in old:
    old = old[:old.index(START)] + old[old.index(END) + len(END):]
text = part.read_text("utf8").rstrip("\n") + "\n"
whole.write_text(old.rstrip("\n") + "\n\n" + START + text + END, encoding="utf8", newline="\n")
print(text.count("[[journey]]"), "entries")
