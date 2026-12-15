"""Print runtime status + recent build/run logs of the owner's Spaces (needs HF_TOKEN)."""
import os, sys, json, re, urllib.request
tok = os.environ["HF_TOKEN"].strip()
H = {"Authorization": f"Bearer {tok}"}
def get(url, n=60000, t=12):
    req = urllib.request.Request(url, headers=H)
    buf = b""
    try:
        with urllib.request.urlopen(req, timeout=t) as r:
            while len(buf) < n:
                c = r.read(4096)
                if not c: break
                buf += c
    except Exception as e:
        buf += f"\n<<{type(e).__name__}: {e}>>".encode()
    return re.sub(r"hf_[A-Za-z0-9]+", "[token]", buf.decode("utf-8", "replace"))
for sp in sys.argv[1:]:
    print(f"===== {sp} runtime =====")
    print(get(f"https://huggingface.co/api/spaces/{sp}/runtime", 4000)[:1500])
    for kind in ("build", "run"):
        txt = get(f"https://huggingface.co/api/spaces/{sp}/logs/{kind}")
        lines = []
        for l in txt.splitlines():
            if l.startswith("data:"):
                try: lines.append(json.loads(l[5:]).get("data", "").rstrip())
                except Exception: lines.append(l[5:])
        print(f"===== {sp} {kind} log (last 80 lines) =====")
        print("\n".join(lines[-80:]))
