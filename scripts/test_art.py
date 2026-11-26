import sys, json, subprocess
sys.path.insert(0, __import__("os").path.dirname(__import__("os").path.abspath(__file__)))
from art import ARTS
js = subprocess.run(["node", "-e", """
const A=require(process.argv[1]);
const out={};for(const k of Object.keys(A))for(const s of ['','-home'])out[k+s]=A[k](s);
console.log(JSON.stringify(out))""", __import__("os").path.join(__import__("os").path.dirname(__import__("os").path.abspath(__file__)), "..", "assets", "art.js")], capture_output=True, text=True, check=True).stdout
js = json.loads(js)
bad = [k for k in js if js[k] != ARTS[k.replace('-home','')]('-home' if k.endswith('-home') else '')]
print("mismatch:", bad or "none", "| compared", len(js))
for k in bad[:1]:
    a, b = js[k], ARTS[k.replace('-home','')]('-home' if k.endswith('-home') else '')
    i = next(i for i in range(min(len(a),len(b))) if a[i]!=b[i]); print(k, "js:", a[i-60:i+60]); print(k, "py:", b[i-60:i+60])
