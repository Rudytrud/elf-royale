"""Runs queued Elf Royale asset jobs against the owner's private HF Spaces.
Each gen/jobs/*.json is {"id", "type": "edit"|"glb", ...}. Jobs with an output already
listed in gen/done.txt are skipped. Token comes from the HF_TOKEN Actions secret."""
import json, os, re, shutil, sys, glob, time, traceback
from gradio_client import Client

jobs_dir, out_dir = sys.argv[1], sys.argv[2]
os.makedirs(out_dir, exist_ok=True)
tok = os.environ.get("HF_TOKEN", "").strip()
if not tok:
    sys.exit("HF_TOKEN secret missing")
clean = lambda e: re.sub(r"hf_[A-Za-z0-9]+", "[token]", str(e))
done = set()
if os.path.exists("gen/done.txt"):
    done = {l.strip() for l in open("gen/done.txt") if l.strip()}
clients = {}
def client(space):
    if space not in clients:
        clients[space] = Client(space, token=tok, verbose=False)
    return clients[space]
log = []
import urllib.request, urllib.parse
HOSTS = {"edit": "https://rudytrud-elf-image-edit.hf.space", "glb": "https://rudytrud-elf-trellis2.hf.space"}
def fetch(p, job, dst):
    if isinstance(p, dict):
        p = p.get("path") or p.get("url")
    if isinstance(p, str) and os.path.exists(p):
        shutil.copy(p, dst); return
    url = p if str(p).startswith("http") else HOSTS[job["type"]] + "/gradio_api/file=" + urllib.parse.quote(str(p))
    req = urllib.request.Request(url, headers={"x-hf-authorization": f"Bearer {tok}", "User-Agent": "elf-royale"})
    with urllib.request.urlopen(req, timeout=120) as r, open(dst, "wb") as f:
        shutil.copyfileobj(r, f)
    if os.path.getsize(dst) < 1000:
        raise RuntimeError(f"download too small from {url}")
for path in sorted(glob.glob(os.path.join(jobs_dir, "*.json"))):
    job = json.load(open(path))
    jid = job["id"]
    if jid in done:
        continue
    t0 = time.time()
    for attempt in (1,):
      try:
          if job["type"] == "edit":
              p = client("Rudytrud/elf-image-edit").predict(job["image_urls"], job["prompt"], int(job.get("seed", 42)),
                  int(job.get("steps", 40)), float(job.get("guidance", 4.0)), int(job.get("width", 1024)), int(job.get("height", 1024)), bool(job.get("fast", False)),
                  api_name="/edit_reference")
              ext = ".png"
          else:
              p = client("Rudytrud/elf-trellis2").predict(job["image_url"], int(job.get("seed", 42)), str(job.get("resolution", "1024")),
                  int(job.get("decimation_target", 300000)), int(job.get("texture_size", 2048)), api_name="/make_glb")
              ext = ".glb"
          fetch(p, job, os.path.join(out_dir, jid + ext))
          log.append({"id": jid, "ok": True, "secs": round(time.time() - t0)})
          print(json.dumps(log[-1]), flush=True)
          break
      except Exception as e:
        err = "".join(traceback.format_exception(e))[-1500:]
        log.append({"id": jid, "ok": False, "attempt": attempt, "secs": round(time.time() - t0), "error": clean(err)})
        print(json.dumps(log[-1]), flush=True)
        time.sleep(20)
json.dump(log, open(os.path.join(out_dir, "log.json"), "w"), indent=1)
