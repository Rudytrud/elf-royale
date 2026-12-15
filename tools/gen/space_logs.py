"""Print runtime status + filtered recent logs of the owner's Spaces (needs HF_TOKEN)."""
import os, sys, json, re, urllib.request
tok = os.environ["HF_TOKEN"].strip()
H = {"Authorization": f"Bearer {tok}"}
def get(url, n=3_000_000, t=20):
    req = urllib.request.Request(url, headers=H); buf = b""
    try:
        with urllib.request.urlopen(req, timeout=t) as r:
            while len(buf) < n:
                c = r.read(65536)
                if not c: break
                buf += c
    except Exception as e:
        buf += f"\n<<{type(e).__name__}: {e}>>".encode()
    return re.sub(r"hf_[A-Za-z0-9]+", "[token]", buf.decode("utf-8", "replace"))
NOISE = re.compile(r"(?!.*elf-diag)\|[ █▏▎▍▌▋▊▉]*\||it/s|B/s|Fetching|Downloading|SyntaxWarning|mathcal")
for sp in sys.argv[1:]:
    rt = get(f"https://huggingface.co/api/spaces/{sp}/runtime", 200000)
    try:
        j = json.loads(rt); print(f"===== {sp} stage={j.get('stage')} hw={j.get('hardware')}")
        em = j.get("errorMessage") or ""
        print("errorMessage tail:\n" + em[-1500:])
    except Exception:
        print(rt[:500])
    txt = get(f"https://huggingface.co/api/spaces/{sp}/logs/run")
    lines = []
    for l in txt.splitlines():
        if l.startswith("data:"):
            try: d = json.loads(l[5:]).get("data", "")
            except Exception: d = l[5:]
            for x in str(d).replace("\r", "\n").splitlines():
                if x.strip() and not NOISE.search(x): lines.append(x.rstrip())
    print(f"===== {sp} run log filtered (last 40) =====")
    print("\n".join(lines[-40:]))
print("===== gated access check =====")
for m in ("facebook/dinov3-vitl16-pretrain-lvd1689m",):
    req = urllib.request.Request(f"https://huggingface.co/{m}/resolve/main/config.json", headers=H, method="HEAD")
    try:
        with urllib.request.urlopen(req, timeout=15) as r: print(m, "ACCESS OK", r.status)
    except Exception as e: print(m, "NO ACCESS", getattr(e, "code", ""), str(e)[:120])
