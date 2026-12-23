"""Fetch fed-annual.pdf (over 1 MB, so not stored). Usage: python3 -I fetch_fed_annual.py <scratch folder>"""
import hashlib
import pathlib
import sys
import urllib.request

URL = "https://www.federalreserve.gov/publications/files/2023-annual-report.pdf"
SIZE = 2255266
SHA256 = "aacf44d05ebbc21f5e78d029864dc69871f88364b61a2ae405ad4ca43143f666"

request = urllib.request.Request(URL, headers={"User-Agent": "qa-fixture-fetch"})
data = urllib.request.urlopen(request).read()
digest = hashlib.sha256(data).hexdigest()
if len(data) != SIZE or digest != SHA256:
    sys.exit(f"mismatch: {len(data)} bytes, sha256 {digest}")
(pathlib.Path(sys.argv[1]) / "fed-annual.pdf").write_bytes(data)
print("fed-annual.pdf written")
