# feeds server.py, where it runs: one job json a line in, one answer a line out, the answer's files inlined (base64)
# python relay.py <jobs dir>
import sys, json, os, time, base64, itertools
J = sys.argv[1]
for n in itertools.count():
    line = sys.stdin.readline()
    if not line:
        break
    job = json.loads(line); jid = f'r{os.getpid()}-{n}'
    tmp = os.path.join(J, jid + '.tmp'); todo = os.path.join(J, jid + '.json'); done = os.path.join(J, jid + '.done')
    json.dump(job, open(tmp, 'w')); os.replace(tmp, todo)
    t0 = time.time()
    while not os.path.exists(done) and (time.time() - t0 < 120 or not os.path.exists(todo)):
        time.sleep(0.02)
    if not os.path.exists(done):  # nobody took the job in 2 min
        os.remove(todo)
        res = dict(ok=False, error='no answer in 2 min: is server.py running on this jobs folder ?')
    else:
        time.sleep(0.01)
        res = json.load(open(done)); os.remove(done)
    files = res.get('files') or []
    res['blobs'] = {os.path.basename(f): base64.b64encode(open(f, 'rb').read()).decode() for f in files if os.path.exists(f)}
    sys.stdout.write(json.dumps(res) + '\n'); sys.stdout.flush()
