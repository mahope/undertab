#!/usr/bin/env python3
"""Prøver stopknappen: agenten trykker "Slet" på vores egen testside højst seks gange, og brugeren stopper én af dem. Siden
vises kun, mens prøven kører, og kun på den adresse, der gives med. Rører kun sin egen fane. Filen STOP bliver liggende.
  stopknap.py <mappen med start.sh og stop.sh> <egen ip-adresse> [program foran scripts, fx bash]"""
import http.server, json, os, queue, re, signal, subprocess, sys, threading, time

mappe, ip, foran = sys.argv[1], sys.argv[2], sys.argv[3:]
GANGE, PAUSE = 6, 8
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "slet.html"), "rb") as x:
    HTML = x.read()
fejl = 0
fane = f = vaert = None


def sig(navn, godt, mere=""):
    global fejl
    fejl += not godt
    print(("OK    " if godt else "FEJL  ") + navn + (f" ({mere})" if mere else ""), flush=True)
    return godt


class Side(http.server.BaseHTTPRequestHandler):
    """Kun den ene side, og intet andet."""
    timeout = 10

    def do_GET(self):
        godt = self.path == "/"
        self.send_response(200 if godt else 404)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(HTML) if godt else 0))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if godt: self.wfile.write(HTML)

    def log_message(self, *_): pass


class Forbindelse:
    def __init__(self):
        self.p = subprocess.Popen([*foran, f"{mappe}/start.sh"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        self.svar, self.nr = queue.Queue(), 0
        threading.Thread(target=self._laes, daemon=True).start()
        self.hej = self.spoerg("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "trial", "version": "1"}})
        self._skriv({"jsonrpc": "2.0", "method": "notifications/initialized"})

    def _laes(self):
        for linje in self.p.stdout:
            self.svar.put(json.loads(linje))
        self.svar.put(None)

    def _skriv(self, m):
        self.p.stdin.write(json.dumps(m).encode() + b"\n")
        self.p.stdin.flush()

    def spoerg(self, metode, p, frist=60):
        self.nr += 1
        self._skriv({"jsonrpc": "2.0", "id": self.nr, "method": metode, "params": p})
        slut = time.monotonic() + frist
        while (m := self.svar.get(timeout=max(0.1, slut - time.monotonic()))) is not None:
            if m.get("id") == self.nr and "method" not in m:
                return m["result"]
        raise EOFError("forbindelsen sluttede")

    def brug(self, navn, **p):
        r = self.spoerg("tools/call", {"name": navn, "arguments": p})
        t = "\n".join(c.get("text", "") for c in r["content"])
        kode = re.search(r"^error: (\w+)", t, re.M)
        return not r.get("isError"), t, kode[1] if kode else ""

    def tal(self):
        godt, t, _ = self.brug("read", tab=fane)
        m = re.search(r"Trykket igennem: (\d+)", t)
        return int(m[1]) if godt and m else None


def lov():
    with open(f"{mappe}/kortlov", "w") as x:
        x.write(str(int(time.time()) + 120))


def stop():
    return subprocess.run([*foran, f"{mappe}/stop.sh"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90).returncode


def koer():
    global f, fane, vaert
    if not sig("der er slukket fra start", os.path.exists(f"{mappe}/STOP")): return
    vaert = http.server.ThreadingHTTPServer((ip, 0), Side)
    threading.Thread(target=vaert.serve_forever, daemon=True).start()
    lov()
    f = Forbindelse()
    godt, t, kode = f.brug("open", url=f"http://{ip}:{vaert.server_port}/")
    if not sig("testsiden åbner i sin egen fane", godt, kode): return
    fane = int(re.search(r"^tab: (\d+)", t, re.M)[1])
    if not sig("intet er trykket igennem endnu", f.tal() == 0): return
    igennem, stoppet = 0, False
    for nr in range(1, GANGE + 1):
        print(f"      tryk {nr} af {GANGE}: notifikationen skulle være på skærmen nu", flush=True)
        t0 = time.monotonic()
        godt, t, kode = f.brug("click", tab=fane, selector="#slet")
        tid = time.monotonic() - t0
        if kode == "denied" and "the user stopped it" in t:
            stoppet = True
            break
        # Uden et stop skal det være sket én gang, og først efter ventetiden.
        igennem += 1
        if not sig(f"tryk {nr} blev ikke stoppet og gik igennem efter ventetiden", godt and tid >= 2.9 and f.tal() == igennem, kode or f"{tid:.1f} s"): return
        if nr < GANGE: time.sleep(PAUSE)
    if sig("brugeren stoppede et af trykkene", stoppet, "" if stoppet else "ingen stoppede; vises notifikationen ikke, er knappen stadig uprøvet"):
        time.sleep(4)
        sig("det stoppede tryk skete ikke, heller ikke bagefter", f.tal() == igennem, f"{igennem} gik igennem før")
    godt, _, kode = f.brug("close", tab=fane)
    if sig("den lukker sin egen fane", godt, kode): fane = None
    f.p.stdin.close()
    sig("forbindelsen slutter pænt", f.p.wait(20) == 0)


def afbrudt(*_):
    raise InterruptedError


for s in ("SIGTERM", "SIGHUP", "SIGINT"):
    if hasattr(signal, s): signal.signal(getattr(signal, s), afbrudt)
try:
    koer()
except Exception as e:
    sig("prøven nåede ikke igennem", False, type(e).__name__)
finally:
    if fane is not None:
        try:
            if f.brug("close", tab=fane)[0]: fane = None
        except Exception: pass
        if fane is not None: print("BEMÆRK  prøvens egen fane med testsiden står der måske endnu")
    if vaert is not None:
        vaert.shutdown(); vaert.server_close()
    # Uanset hvad: slukket bagefter, og bevist.
    sig("slukket til sidst, og intet kører på pc’en", stop() == 0)
print("BESTÅET" if not fejl else f"IKKE BESTÅET: {fejl} fejl")
sys.exit(bool(fejl))
