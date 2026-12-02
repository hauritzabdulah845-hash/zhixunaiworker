"""Mirror every static asset referenced by the target SPA, recursively."""
import os
import re
import subprocess
import sys

BASE = "https://ai-niu.yniuniu.cn/"
ROOT = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(ROOT, "assets")
os.makedirs(ASSETS, exist_ok=True)

PATTERN = re.compile(r"[\"'](?:\./)?([A-Za-z0-9_.@-]+\.(?:js|css|woff2?|ttf|png|svg|ico|json))[\"']")


def fetch(name):
    path = os.path.join(ASSETS, name)
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return False
    r = subprocess.run(
        ["curl", "-sSL", "--ssl-no-revoke", "--retry", "2", BASE + name, "-o", path],
        capture_output=True,
        text=True,
    )
    if r.returncode != 0 or not os.path.exists(path) or os.path.getsize(path) == 0:
        print("FAILED", name, r.stderr[:200], file=sys.stderr)
        if os.path.exists(path):
            os.remove(path)
        return False
    return True


def known_assets():
    html = open(os.path.join(ROOT, "index.html"), encoding="utf-8", errors="ignore").read()
    names = set(re.findall(r"(?:src|href)=\"/([^\"]+)\"", html))
    names |= set(re.findall(r"\./([A-Za-z0-9_.@-]+\.(?:js|css))", html))
    return names


def main():
    queue = known_assets()
    seen = set()
    rounds = 0
    while queue:
        rounds += 1
        batch = sorted(queue - seen)
        seen |= set(batch)
        if not batch:
            break
        added = 0
        for name in batch:
            if fetch(name):
                added += 1
        print(f"round {rounds}: checked {len(batch)}, downloaded {added}, total known {len(seen)}")
        found = set()
        for name in sorted(seen):
            path = os.path.join(ASSETS, name)
            if not os.path.exists(path) or not name.endswith((".js", ".css")):
                continue
            text = open(path, encoding="utf-8", errors="ignore").read()
            found |= set(PATTERN.findall(text))
        new = found - seen
        queue |= new
        if not new:
            break
    print("DONE", len(seen), "assets in", ASSETS)


if __name__ == "__main__":
    main()
