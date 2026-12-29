#!/usr/bin/env python3
"""Prøver vejen fra helper til Undertab på https://example.com og intet andet. Skriver kun OK eller FEJL pr. trin, aldrig
sidens tekst, andre faner eller nøgler. Rører kun den fane, den selv har åbnet. Filen STOP bliver liggende hele tiden:
prøven får kun lov i to minutter ad gangen, så en prøve, der dør, efterlader der slukket.
  proev.py <mappen med start.sh og stop.sh> [program foran scripts, fx bash]"""
import json, os, queue, re, signal, subprocess, sys, threading, time

mappe, foran = sys.argv[1], sys.argv[2:]
SIDE, VERSION = "https://example.com/", "0.0.6"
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
    if not sig("Undertab svarer med den ventede version", f.hej["serverInfo"]["version"] == VERSION, f.hej["serverInfo"]["version"]): return
    n = len(f.spoerg("tools/list", {})["tools"])
    sig("værktøjerne er der", n == 17, str(n))
    t0 = time.monotonic()
    godt, t, kode = f.brug("open", url=SIDE)
    if not sig("siden åbner i sin egen fane", godt, kode or f"{time.monotonic() - t0:.1f} s"): return
    fane = int(re.search(r"^tab: (\d+)", t, re.M)[1])
    godt, t, kode = f.brug("read", tab=fane)
    sig("siden kan læses", godt and "Example Domain" in t, kode)
    # Afbrydelse: ssh dræbes uden varsel, og stop.sh skal bevise, at intet kører på pc’en.
    pid = open(f"{mappe}/pid").read().strip()
    subprocess.run([*foran, "-c", f"kill -9 {pid}"]) if foran else os.kill(int(pid), signal.SIGKILL)
    f.p.wait(20)
    sig("efter en afbrydelse: intet kører på pc’en", stop() == 0)
    f2 = subprocess.run([*foran, f"{mappe}/start.sh"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30)
    sig("slukket betyder slukket", f2.returncode == 3)
    lov()
    f = Forbindelse()
    godt, _, kode = f.brug("read", tab=fane)
    sig("den kommer igen og har sin fane", godt, kode)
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
