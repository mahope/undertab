#!/usr/bin/env python3
"""Prøver på https://example.com, at højst 32 kald er i gang ad gangen. Tager godt et minut. Skriver kun OK eller FEJL pr.
trin. Rører kun sin egen fane. Filen STOP bliver liggende: prøven får kun lov i to minutter.
  loft.py <mappen med start.sh og stop.sh> [program foran scripts, fx bash]"""
import json, os, queue, re, signal, subprocess, sys, threading, time

mappe, foran = sys.argv[1], sys.argv[2:]
SIDE = "https://example.com/"
fejl = 0
fane = f = None


def sig(navn, godt, mere=""):
    global fejl
    fejl += not godt
    print(("OK    " if godt else "FEJL  ") + navn + (f" ({mere})" if mere else ""), flush=True)
    return godt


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


def lov():
    with open(f"{mappe}/kortlov", "w") as x:
        x.write(str(int(time.time()) + 120))


def stop():
    return subprocess.run([*foran, f"{mappe}/stop.sh"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90).returncode


def koer():
    global f, fane
    if not sig("der er slukket fra start", os.path.exists(f"{mappe}/STOP")): return
    lov()
    f = Forbindelse()
    godt, t, kode = f.brug("open", url=SIDE)
    if not sig("siden åbner i sin egen fane", godt, kode): return
    fane = int(re.search(r"^tab: (\d+)", t, re.M)[1])
    # 33 kald på én gang, som venter på en tekst, der aldrig kommer. Hvert giver op af sig selv efter et minut.
    t0, foerste = time.monotonic(), f.nr + 1
    for _ in range(33):
        f.nr += 1
        f._skriv({"jsonrpc": "2.0", "id": f.nr, "method": "tools/call", "params": {"name": "wait", "arguments": {"tab": fane, "for": {"text": "denne tekst kommer aldrig"}}}})
    svar = {}
    while len(svar) < 33:
        m = f.svar.get(timeout=max(0.1, 100 - (time.monotonic() - t0)))
        if m is None: raise EOFError("forbindelsen sluttede")
        if "method" in m or "id" not in m: continue
        t = "\n".join(c.get("text", "") for c in m["result"]["content"])
        k = re.search(r"^error: (\w+)", t, re.M)
        svar[m["id"] - foerste] = (k[1] if k else "", time.monotonic() - t0)
    afvist = [n for n, (k, _) in svar.items() if k == "too_many_calls"]
    sig("32 kald tages, og nummer 33 afvises", afvist == [32] and all(svar[n][0] == "timeout" for n in range(32)), f"afvist: {len(afvist)}")
    sig("den afvises med det samme", svar[32][1] < 5, f"{svar[32][1]:.1f} s")
    godt, _, kode = f.brug("read", tab=fane)
    sig("bagefter virker det som før", godt, kode)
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
        if fane is not None: print("BEMÆRK  prøvens egen fane med example.com står der måske endnu")
    # Uanset hvad: slukket bagefter, og bevist.
    sig("slukket til sidst, og intet kører på pc’en", stop() == 0)
print("BESTÅET" if not fejl else f"IKKE BESTÅET: {fejl} fejl")
sys.exit(bool(fejl))
