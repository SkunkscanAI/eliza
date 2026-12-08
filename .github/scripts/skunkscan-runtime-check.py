#!/usr/bin/env python3
"""
Checks a RUNNING SkunkScan backend (a throwaway one, never production):

1. waits until the plugin list stops changing (plugins keep loading after the
   server first reports ready);
2. requires exactly the expected plugins;
3. requires the code-running, file, browser and workflow actions to be gone,
   and the terminal route to refuse the API token;
4. calls every route that plugins mounted, without a token;
5. runs the account flow: register, log in, history, delete.

    python3 skunkscan-runtime-check.py BASE_URL API_TOKEN plugin,plugin,...
"""
import http.client
import json
import os
import re
import sys
import time
from http.cookies import SimpleCookie
from urllib.parse import urlsplit

BASE, TOKEN, EXPECTED = sys.argv[1], sys.argv[2], set(sys.argv[3].split(","))

# Must not be registered at all.
FORBIDDEN_ACTIONS = ("FILE", "WORKTREE", "EVAL_CODE", "WORKFLOW", "BROWSER")
# Part of the built-in "eliza" plugin, which also holds SkunkScan's database
# tables, so settings cannot remove them. Listed so a change is noticed. SHELL
# can only run through the terminal route, which is checked below.
KNOWN_REMAINING = ("SHELL", "PLUGIN_INSTALL", "TRIGGER_CREATE")
# Plugin routes that are public on purpose.
PUBLIC_PLUGIN_ROUTES = {"/api/media/:filename"}

OUTSIDE = {"Host": "api.skunkscan.net", "X-Forwarded-For": "203.0.113.9", "Content-Type": "application/json"}
AUTH = {**OUTSIDE, "Authorization": f"Bearer {TOKEN}"}
failures = []


def call(method, path, headers=OUTSIDE, body=None):
    parts = urlsplit(BASE)
    connection = http.client.HTTPConnection(parts.hostname, parts.port, timeout=30)
    try:
        connection.request(method, path, body=body, headers=headers)
        response = connection.getresponse()
        return response.status, response.read().decode(errors="replace"), response.getheader("Set-Cookie")
    finally:
        connection.close()


def snapshot():
    status, text, _ = call("GET", "/api/runtime?depth=5&maxArrayLength=400&maxObjectEntries=200", AUTH)
    if status != 200:
        sys.exit(f"/api/runtime with the token answered {status}")
    data = json.loads(text)
    plugins = [p["name"].replace("@elizaos/plugin-", "") for p in data["order"]["plugins"]]
    actions = {a["name"] for a in data["order"]["actions"]}
    return plugins, actions, data


def settle(quiet_seconds=60, minimum_seconds=90, timeout=420):
    started = changed = time.time()
    previous = None
    while True:
        current = snapshot()
        names = (tuple(current[0]), len(current[1]))
        now = time.time()
        if names != previous:
            previous, changed = names, now
        if now - changed >= quiet_seconds and now - started >= minimum_seconds:
            return current
        if now - started > timeout:
            sys.exit("the plugin list never settled")
        time.sleep(5)


def items(node):
    if isinstance(node, dict):
        for key in ("items", "values", "entries"):
            if isinstance(node.get(key), list):
                return node[key]
    return node if isinstance(node, list) else []


def prop(node, key):
    if not isinstance(node, dict):
        return None
    return node.get(key, (node.get("properties") or {}).get(key))


plugins, actions, data = settle()
print("plugins:", ", ".join(plugins))
if set(plugins) != EXPECTED:
    failures.append(f"plugin list differs - unexpected: {sorted(set(plugins) - EXPECTED)}, missing: {sorted(EXPECTED - set(plugins))}")

risky = sorted(a for a in actions if a in FORBIDDEN_ACTIONS or a.startswith("BROWSER_"))
if risky:
    failures.append(f"forbidden actions are registered: {risky}")
print(f"actions: {len(actions)} | known and still present: {[a for a in KNOWN_REMAINING if a in actions]}")

status, text, _ = call("POST", "/api/terminal/run", AUTH, json.dumps({"command": "echo check"}))
print(f"terminal route with the API token: {status}")
if status != 403:
    failures.append(f"terminal route answered {status}, expected 403: {text[:120]}")

routes = items(prop(data["sections"]["runtime"], "routes") or [])
checked = 0
for route in routes:
    path, method, public = prop(route, "path"), prop(route, "type"), prop(route, "public")
    if not isinstance(path, str) or method in (None, "STATIC"):
        continue
    checked += 1
    if public is True:
        if path not in PUBLIC_PLUGIN_ROUTES:
            failures.append(f"unexpected public plugin route: {method} {path}")
        continue
    status = call(method, re.sub(r":[A-Za-z]+\*?", "x", path), OUTSIDE, "{}" if method in ("POST", "PUT", "PATCH") else None)[0]
    if status != 401:
        failures.append(f"plugin route without a token: {method} {path} -> {status}")
if checked == 0:
    failures.append("no plugin routes found - the route extraction looks broken")
print(f"plugin routes checked: {checked}")

# Handed to skunkscan-only-check.py, which must see all of these refused.
if os.environ.get("SKUNKSCAN_PLUGIN_ROUTES_OUT"):
    paths = [prop(route, "path") for route in routes]
    with open(os.environ["SKUNKSCAN_PLUGIN_ROUTES_OUT"], "w") as out:
        json.dump(sorted({p for p in paths if isinstance(p, str)}), out)

# This server runs with SkunkScan-only mode OFF, so the token must open the full
# API and the WebSocket again: this is what the rollback relies on.
for path in ("/api/runtime?depth=1", "/api/config", "/api/plugins", "/api/skunkscan/plugins"):
    status = call("GET", path, AUTH)[0]
    if status != 200:
        failures.append(f"mode off: GET {path} with the token -> {status}")
upgrade = {**AUTH, "Connection": "Upgrade", "Upgrade": "websocket", "Sec-WebSocket-Version": "13",
           "Sec-WebSocket-Key": "c2t1bmtzY2FuLWNpLWtleQ=="}
parts = urlsplit(BASE)
socket_check = http.client.HTTPConnection(parts.hostname, parts.port, timeout=30)
socket_check.request("GET", "/ws", headers=upgrade)
status = socket_check.getresponse().status
socket_check.close()
print(f"mode off: WebSocket upgrade with the token -> {status}")
if status != 101:
    failures.append(f"mode off: WebSocket upgrade -> {status}, expected 101")

email, password = f"ci-{int(time.time())}@example.test", "CiThrowaway9!Check"
credentials = json.dumps({"email": email, "password": password})
json_headers = {"Content-Type": "application/json"}
results = {"register": call("POST", "/api/skunkscan/auth/register", json_headers, credentials)[0]}
status, _, cookie = call("POST", "/api/skunkscan/auth/login", json_headers, credentials)
results["login"] = status
jar = SimpleCookie(cookie or "")
session = {**json_headers, "Cookie": "; ".join(f"{k}={v.value}" for k, v in jar.items())}
results["history"] = call("GET", "/api/skunkscan/investigations", session)[0]
results["delete"] = call("POST", "/api/skunkscan/auth/delete-account", session, json.dumps({"password": password}))[0]
results["login after delete"] = call("POST", "/api/skunkscan/auth/login", json_headers, credentials)[0]
results["bad address"] = call("POST", "/api/skunkscan/trust-check", json_headers, json.dumps({"chain": "bitcoin", "address": "nope"}))[0]
print("account flow:", results)
wanted = {"register": 201, "login": 200, "history": 200, "delete": 200, "login after delete": 401, "bad address": 400}
if results != wanted:
    failures.append(f"account flow: {results}, expected {wanted}")

health = json.loads(call("GET", "/api/health", json_headers)[1])
summary = f"canRespond={health.get('canRespond')} plugins={health.get('plugins')}"
print("health:", summary)
print(f"::notice title=Runtime check::{len(plugins)} plugins: {', '.join(plugins)} | {summary}")

if failures:
    for failure in failures:
        print(f"::error title=Runtime check::{failure}")
    sys.exit(f"{len(failures)} check(s) failed")
print("all checks passed")
