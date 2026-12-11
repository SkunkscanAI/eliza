#!/usr/bin/env python3
"""
Checks a RUNNING throwaway backend with SkunkScan-only mode ON (never
production):

1. waits for the plugin list (/api/skunkscan/plugins) to settle and requires
   exactly the expected plugins;
2. calls every other path known from the sources and the plugins WITH a valid
   token, with every method, and requires 404; WebSocket upgrades too;
3. runs what the website and emails use: health, preflight, register, email
   verification, login, checks, history, password reset, limit messages,
   account deletion.

The server must be started with the fake Blockchair preload and with
SKUNKSCAN_RESEND_API_URL=http://127.0.0.1:8025/emails (this script is that
mail server), SKUNKSCAN_WEB_BASE_URL=https://skunkscan.net and
ELIZA_ALLOWED_ORIGINS=https://skunkscan.net.

    python3 skunkscan-only-check.py BASE_URL API_TOKEN plugin,... [plugin-routes.json]
"""
import base64
import http.client
import importlib.util
import json
import os
import pathlib
import re
import sys
import threading
import time
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

BASE, TOKEN, EXPECTED = sys.argv[1], sys.argv[2], set(sys.argv[3].split(","))
PLUGIN_ROUTES_FILE = sys.argv[4] if len(sys.argv) > 4 else None
MAIL_PORT = int(os.environ.get("SKUNKSCAN_CI_MAIL_PORT", "8025"))

# What must stay open. Written out here on purpose, independently of the code.
OPEN = {"/api/health", *("/api/skunkscan/" + p for p in (
    "ready", "plugins", "trust-check", "wallet", "investigations",
    "auth/register", "auth/login", "auth/logout", "auth/me", "auth/verify-email",
    "auth/forgot-password", "auth/reset-password", "auth/delete-account"))}

# Checked by name whatever the source scan finds.
EXTRA = ["/", "/ws", "/pair", "/pair?token=x", "/trust-check", "/health", "/favicon.ico", "/index.html",
         "/v1", "/v1/models", "/v1/chat/completions", "/webhooks/bluebubbles", "/webhooks/x",
         "/api", "/api/", "/api/runtime", "/api/config", "/api/secrets", "/api/plugins", "/api/status",
         "/api/auth/status", "/api/first-run/status", "/api/whatsapp/webhook", "/api/media/x.png",
         "/api/cloud/status", "/api/terminal/run", "/api/skunkscan", "/api/skunkscan/",
         "/api/skunkscan/unknown", "/api/skunkscan/auth/unknown", "/api/health/", "/API/HEALTH",
         "//api/health", "/api/config/../health", "/api/skunkscan/auth/../../config",
         "/api/skunkscan/ready/../../config", "/api/health%2f..%2fconfig", "/api/%68ealth"]

# Must match the fake Blockchair preload.
ADDRESSES = ["1BoatSLRHtKNngkdXEeobR76b53LETtpyT", "1CounterpartyXXXXXXXXXXXXXXXUWLpVr",
             "1BitcoinEaterAddressDontSendf59kuE", "12c6DSiU4Rq3P4ZxziKxzrL5LmMBrzjrJX",
             "1HLoD9E4SDFFPDiYfNYnkBLQ85Y51J3Zb1", "1FvzCLoTPGANNjWoUo6jUGuAG3wg1w4YjR",
             "15ubicBBWFnvoZLT7GiU2qxjRaKJPdkDMG", "1JfbZRwdDHKZmuiZgYArJZhcuuzuw2HuMu"]

failures, mails = [], []


class Mail(BaseHTTPRequestHandler):
    def do_POST(self):
        mails.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'{"id":"ci"}')

    def log_message(self, *args):
        pass


def request(method, path, headers=None, body=None):
    parts = urlsplit(BASE)
    connection = http.client.HTTPConnection(parts.hostname, parts.port, timeout=60)
    try:
        connection.request(method, path, body=body, headers={"Host": "api.skunkscan.net", **(headers or {})})
        response = connection.getresponse()
        return response.status, response.read().decode(errors="replace"), response
    finally:
        connection.close()


def api(method, path, ip, body=None, cookie=None):
    """A call the way the website makes it: no token, a visitor address."""
    headers = {"X-Real-IP": ip, "Origin": "https://skunkscan.net", "Content-Type": "application/json"}
    if cookie:
        headers["Cookie"] = cookie
    status, text, response = request(method, path, headers, json.dumps(body) if body is not None else None)
    data = json.loads(text) if text.startswith("{") else {}
    jar = SimpleCookie(response.getheader("Set-Cookie") or "")
    return status, data, "; ".join(f"{k}={v.value}" for k, v in jar.items())


def expect(label, got, want):
    if got != want:
        failures.append(f"{label}: got {got!r}, expected {want!r}")


AUTH = {"Authorization": f"Bearer {TOKEN}", "X-Api-Key": TOKEN, "X-Eliza-Token": TOKEN,
        "X-Forwarded-For": "203.0.113.9", "Content-Type": "application/json"}


def plugin_names():
    status, text, _ = request("GET", "/api/skunkscan/plugins", AUTH)
    if status != 200:
        sys.exit(f"/api/skunkscan/plugins with the token answered {status}")
    return [name.replace("@elizaos/plugin-", "") for name in json.loads(text)["plugins"]]


def settle(quiet_seconds=60, minimum_seconds=90, timeout=420):
    started = changed = time.time()
    previous = None
    while True:
        current, now = plugin_names(), time.time()
        if current != previous:
            previous, changed = current, now
        if now - changed >= quiet_seconds and now - started >= minimum_seconds:
            return current
        if now - started > timeout:
            sys.exit("the plugin list never settled")
        time.sleep(5)


def source_paths():
    script = pathlib.Path(__file__).with_name("skunkscan-route-sweep.py")
    spec = importlib.util.spec_from_file_location("route_sweep", script)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.collect_paths()


def sweep():
    paths = set(EXTRA) | set(source_paths())
    if PLUGIN_ROUTES_FILE:
        routes = json.loads(pathlib.Path(PLUGIN_ROUTES_FILE).read_text())
        if not routes:
            failures.append("the plugin route file is empty")
        paths |= {re.sub(r":[A-Za-z]+\*?", "x", path) for path in routes}
    refused = sorted(p for p in paths if p.split("?")[0] not in OPEN)
    if len(refused) < 200:
        sys.exit(f"only {len(refused)} paths to refuse - the path collection looks broken")
    wrong = []
    for path in refused:
        for method in ("GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"):
            try:
                body = "{}" if method in ("POST", "PUT", "PATCH") else None
                status = request(method, path, AUTH, body)[0]
            except Exception as error:  # a hung or dropped request is a failure too
                status = type(error).__name__
            if status != 404:
                wrong.append(f"{method} {path} -> {status}")
    print(f"refused with a valid token: {len(refused)} paths x 7 methods, {len(wrong)} wrong")
    if wrong:
        failures.append(f"{len(wrong)} requests were not refused, e.g. {wrong[:15]}")

    upgrade = {"Connection": "Upgrade", "Upgrade": "websocket", "Sec-WebSocket-Version": "13",
               "Sec-WebSocket-Key": base64.b64encode(os.urandom(16)).decode()}
    for path in ("/ws", f"/ws?token={TOKEN}", "/api/health", "/api/local-inference/device-bridge"):
        try:
            status = request("GET", path, {**AUTH, **upgrade})[0]
        except Exception as error:
            status = type(error).__name__
        expect(f"WebSocket upgrade {path.split('?')[0]}", status, 404)


def mailed_token(email, page):
    for _ in range(100):
        for mail in mails:
            found = re.search(rf"https://skunkscan\.net/{page}\?token=([^\s\"<]+)", mail.get("text", ""))
            if found and email in mail.get("to", []):
                return unquote(found.group(1))
        time.sleep(0.2)
    failures.append(f"no /{page} email arrived")
    return "missing"


def flows():
    status, data, _ = api("GET", "/api/health", "198.51.100.1")
    expect("health", (status, data.get("database")), (200, "ok"))
    status, data, _ = api("GET", "/api/skunkscan/ready", "198.51.100.1")
    expect("ready", (status, data.get("ready")), (200, True))
    expect("sanctions list loaded at startup", data.get("sanctionsList"), "loaded")
    expect("plugin list without a token", api("GET", "/api/skunkscan/plugins", "198.51.100.1")[0], 401)
    preflight = {"Origin": "https://skunkscan.net", "Access-Control-Request-Method": "POST"}
    status, _, response = request("OPTIONS", "/api/skunkscan/auth/login", preflight)
    expect("website preflight", (status, response.getheader("Access-Control-Allow-Origin")),
           (204, "https://skunkscan.net"))

    ip, email = "198.51.100.10", f"ci-{int(time.time())}@example.test"
    first, second = "CiThrowaway9!Check", "CiThrowaway9!Second"
    status, _, cookie = api("POST", "/api/skunkscan/auth/register", ip, {"email": email, "password": first})
    expect("register", status, 201)
    status, data, _ = api("POST", "/api/skunkscan/auth/verify-email", ip,
                          {"token": mailed_token(email, "verify-email")})
    expect("verify email from the link", (status, data.get("verified")), (200, True))
    status, _, cookie = api("POST", "/api/skunkscan/auth/login", ip, {"email": email, "password": first})
    expect("login", status, 200)
    expect("me", api("GET", "/api/skunkscan/auth/me", ip, cookie=cookie)[0], 200)

    check = lambda path, address, who, session=None: api(
        "POST", f"/api/skunkscan/{path}", who, {"chain": "bitcoin", "address": address}, session)

    # Signed in: 5 fresh checks a day.
    expect("signed-in check", check("wallet", ADDRESSES[0], ip, cookie)[0], 200)
    status, data, _ = api("GET", "/api/skunkscan/investigations", ip, cookie=cookie)
    expect("history lists the check", (status, ADDRESSES[0] in json.dumps(data)), (200, True))
    for address in ADDRESSES[1:5]:
        expect("signed-in check within the daily limit", check("wallet", address, ip, cookie)[0], 200)
    time.sleep(61)  # a new per-minute window, so the daily limit is what answers
    status, data, _ = check("wallet", ADDRESSES[5], ip, cookie)
    expect("signed-in daily limit",
           (status, "You've used your 5 checks for today" in data.get("message", "")), (429, True))

    # Anonymous: 2 fresh checks a day, then the invitation to register.
    anonymous = "198.51.100.20"
    expect("anonymous trust check", check("trust-check", ADDRESSES[6], anonymous)[0], 200)
    expect("anonymous report", check("wallet", ADDRESSES[7], anonymous)[0], 200)
    status, data, _ = check("trust-check", ADDRESSES[5], anonymous)
    expect("anonymous daily limit",
           (status, "Create a free account" in data.get("message", ""), (data.get("action") or {}).get("href")),
           (429, True, "/register"))

    # Per minute: cached answers count too.
    burst = "198.51.100.30"
    statuses = [check("trust-check", ADDRESSES[0], burst)[0] for _ in range(6)]
    status, data, _ = check("trust-check", ADDRESSES[0], burst)
    expect("per-minute limit",
           (statuses, "lot of checks in a minute" in data.get("message", "")),
           ([200, 200, 200, 200, 200, 429], True))

    expect("forgot password", api("POST", "/api/skunkscan/auth/forgot-password", ip, {"email": email})[0], 200)
    status = api("POST", "/api/skunkscan/auth/reset-password", ip,
                 {"token": mailed_token(email, "reset-password"), "newPassword": second})[0]
    expect("reset password from the link", status, 200)
    expect("old session ended", api("GET", "/api/skunkscan/auth/me", ip, cookie=cookie)[0], 401)
    status, _, cookie = api("POST", "/api/skunkscan/auth/login", ip, {"email": email, "password": second})
    expect("login with the new password", status, 200)
    expect("logout", api("POST", "/api/skunkscan/auth/logout", ip, {}, cookie)[0], 200)
    _, _, cookie = api("POST", "/api/skunkscan/auth/login", ip, {"email": email, "password": second})
    expect("delete account",
           api("POST", "/api/skunkscan/auth/delete-account", ip, {"password": second}, cookie)[0], 200)
    expect("login after deletion",
           api("POST", "/api/skunkscan/auth/login", ip, {"email": email, "password": second})[0], 401)


server = ThreadingHTTPServer(("127.0.0.1", MAIL_PORT), Mail)
threading.Thread(target=server.serve_forever, daemon=True).start()

plugins = settle()
print("plugins:", ", ".join(plugins))
if set(plugins) != EXPECTED:
    failures.append(f"plugin list differs - unexpected: {sorted(set(plugins) - EXPECTED)}, "
                    f"missing: {sorted(EXPECTED - set(plugins))}")
sweep()
flows()
print(f"::notice title=SkunkScan-only check::{len(plugins)} plugins | emails captured: {len(mails)} | "
      f"failures: {len(failures)}")

if failures:
    for failure in failures:
        print(f"::error title=SkunkScan-only check::{failure}")
    sys.exit(f"{len(failures)} check(s) failed")
print("all checks passed")
