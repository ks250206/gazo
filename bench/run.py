"""Time only the operation, and collect process peak RSS with wait4 on Linux."""
import argparse
import json
import os
import pathlib
import platform
import statistics
import subprocess
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
CASES = {
    "box_blur": "f.box_blur(p, 7)?.data",
    "sobel": "f.edges(p, f.Sobel)?.data",
    "sauvola": "s.adaptive(p, 7, s.Sauvola(0.2, 128.0))?.data",
}

def render(case, size):
    expr = CASES[case]
    term = "if x { 1.0 } else { 0.0 }" if case == "sauvola" else "x"
    return f"""import gazo as g
import gazo.filter as f
import gazo.segmentation as s

async fn main() -> Result[Unit, String] effects {{ Async, Console, Clock }} {{
  let side = {size}
  let values = (0..<(side*side)).map(fn(i:Int) {{ ((i*17 + (i/side)*29 + (i%31)*3)%256).to_f64() }}).collect()
  let p = g.Plane.new(side,side,values)?
  let begin = await Clock.monotonic_nanos()?
  let result = {expr}
  let end = await Clock.monotonic_nanos()?
  assert result.len() == values.len()
  let mut total = 0.0
  let mut weighted = 0.0
  for i in 0..<result.len() {{
    let x = result[i]
    let v = {term}
    total += v
    weighted += v * (i%97).to_f64()
  }}
  println(end-begin)
  println([total,weighted])
  Ok(())
}}
"""

def run(path):
    with tempfile.TemporaryFile() as out:
        with subprocess.Popen(["shiki","run","--frontend","stage0","--target","interpreter"],
                              cwd=path,stdout=out) as proc:
            _, status, usage = os.wait4(proc.pid,0)
            proc.returncode = os.waitstatus_to_exitcode(status)
            if proc.returncode:
                raise SystemExit(f"Shiki exited with {proc.returncode}")
        out.seek(0)
        ns, checks = out.read().splitlines()
        return int(ns)/1e6, usage.ru_maxrss/1024, json.loads(checks)

def benchmark(root,case,size,repeats):
    with tempfile.TemporaryDirectory() as tmp:
        path = pathlib.Path(tmp)
        (path/"src").mkdir()
        (path/"shiki.toml").write_text('[package]\nname = "performance"\nversion = "1.0.0"\nedition = "2026"\n[dependencies]\ngazo = { path = '+json.dumps(str(root.resolve()))+' }\n')
        (path/"src/main.shiki").write_text(render(case,size))
        samples = [run(path) for _ in range(repeats)]
    times, memory, checks = zip(*samples)
    if not all(c == checks[0] for c in checks):
        raise SystemExit("inconsistent output")
    return dict(ms=round(statistics.median(times),2),rss_mib=round(statistics.median(memory),2),
                samples_ms=times,samples_mib=memory,checks=checks[0])

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root",type=pathlib.Path,default=ROOT)
    parser.add_argument("--size",type=int,default=1024)
    parser.add_argument("--repeats",type=int,default=3)
    parser.add_argument("--case",choices=CASES)
    args=parser.parse_args()
    if platform.system()!="Linux" or args.size<1 or args.repeats<1:
        parser.error("Linux and positive size/repeats required")
    for case in [args.case] if args.case else CASES:
        print(json.dumps(dict(case=case,side=args.size,**benchmark(args.root,case,args.size,args.repeats))),flush=True)
