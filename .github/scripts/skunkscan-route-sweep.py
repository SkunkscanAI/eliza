#!/usr/bin/env python3
"""
Calls every API path found in the server sources WITHOUT a token and fails if
any route that should be protected answers with anything but 401.

Requests carry an outside-looking Host and X-Forwarded-For, so the server does
not treat them as trusted local calls. Usage (server already running):

    python3 .github/scripts/skunkscan-route-sweep.py http://127.0.0.1:3000
"""
import http.client
import pathlib
import re
import sys
from urllib.parse import urlsplit

ROOT = pathlib.Path(__file__).resolve().parents[2]
SOURCES = ["packages/agent/src", "packages/shared/src", "packages/app-core/src"]
LITERAL = re.compile(r"""["'`](/(?:api|v1)(?:/[A-Za-z0-9_.:-]+)+/?)""")

# Public on purpose. Everything else under /api and /v1 must require the token.
PUBLIC_EXACT = {"/api/health", "/api/skunkscan/ready", "/api/skunkscan/trust-check",
                "/api/skunkscan/wallet", "/api/skunkscan/investigations", "/api/whatsapp/webhook"}
PUBLIC_PREFIX = ("/api/auth/", "/api/skunkscan/auth/", "/api/media/")

# Checked by name so that a refactor that moves path literals can't drop them.
MUST_PROTECT = ["/api/config", "/api/secrets", "/api/custom-actions", "/api/terminal/run", "/api/plugins",
                "/api/memories", "/api/workbench/vfs/projects", "/api/database/config", "/api/logs",
                "/api/agent/export", "/api/files", "/api/status", "/v1/models"]

HEADERS = {"Host": "api.skunkscan.net", "X-Forwarded-For": "203.0.113.9", "Content-Type": "application/json"}


def collect_paths():
    found = set(MUST_PROTECT)
    for source in SOURCES:
        for file in (ROOT / source).rglob("*.ts"):
            if file.name.endswith(".test.ts"):
                continue
            for match in LITERAL.findall(file.read_text(encoding="utf-8", errors="ignore")):
                found.add(re.sub(r":[A-Za-z]+", "x", match.rstrip("/")))
    return sorted(found)


def call(base, method, path):
    parts = urlsplit(base)
    connection = http.client.HTTPConnection(parts.hostname, parts.port, timeout=20)
    try:
        connection.request(method, path, body="{}" if method in ("POST", "PUT") else None, headers=HEADERS)
        response = connection.getresponse()
        response.read(200)
        return response.status
    finally:
        connection.close()


def main():
    base = sys.argv[1]
    paths = collect_paths()
    protected = [p for p in paths if p not in PUBLIC_EXACT and not p.startswith(PUBLIC_PREFIX)]
    if len(protected) < 200:
        sys.exit(f"only {len(protected)} protected paths found - the path extraction looks broken")

    failures = []
    for path in protected:
        for method in ("GET", "POST", "PUT", "DELETE"):
            try:
                status = call(base, method, path)
            except Exception as error:  # a hung or dropped request is a failure too
                status = type(error).__name__
            if status != 401:
                failures.append(f"{method} {path} -> {status}")

    # The public SkunkScan routes must still be reachable (no provider calls here).
    expected = [("POST", "/api/skunkscan/trust-check", 400), ("GET", "/api/skunkscan/investigations", 401),
                ("GET", "/api/skunkscan/auth/me", 401), ("GET", "/api/skunkscan/ready", 200)]
    for method, path, want in expected:
        got = call(base, method, path)
        if got != want:
            failures.append(f"{method} {path} -> {got}, expected {want}")

    print(f"checked {len(protected)} protected paths x 4 methods")
    if failures:
        print("\n".join(failures[:60]))
        sys.exit(f"{len(failures)} unexpected responses")
    print("all protected routes require the token")


if __name__ == "__main__":
    main()
