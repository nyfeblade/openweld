"""Repack the licensed Salamander samples for the offline JS sampler.
Usage: python3 scripts/prepare-grand.py <download-cache>   (needs ffmpeg and curl)
"""
import array, concurrent.futures, json, math, pathlib, subprocess, sys, tempfile, base64
cache=pathlib.Path(sys.argv[1])
cache.mkdir(parents=True, exist_ok=True)
out=pathlib.Path(__file__).resolve().parent.parent/'src/studio/band/grand/index.js'
out.parent.mkdir(parents=True,exist_ok=True)
commit='3382bf9496bba2486f5ab0de55a264d1dfc38404'
base='https://raw.githubusercontent.com/sfzinstruments/SalamanderGrandPiano/'+commit+'/Samples/'
tune=[10,13,11,-3,-9,-9,-11,-7,-4,0,-6,-3,-3,-6,-3,0,-4,-8,-8,-5,-7,-8,-12,-13,-12,-17,-17,-27,-38,-38]
def take(args):
    key,v,art=args
    spelling=['C','D#','F#','A'][key%12//3]+str(key//12-1)
    name=(spelling+'v'+str(v) if art=='note' else 'rel'+str(key-20) if art=='release' else ('pedalD1' if art=='down' else 'pedalU1'))+'.flac'
    local=cache/name
    if not local.exists():
        data=subprocess.check_output(['curl','-fsSL','--retry','3',base+name.replace('#','%23')])
        assert data[:4]==b'fLaC'
        local.write_bytes(data)
    # Retain the stereo image and the complete attack. Trim only pre-strike silence.
    note=art=='note'
    rate=32000 if note else 24000
    length=(6.6 if key<=54 else 5.4 if key<=75 else 3.9) if note else .55
    proc=['ffmpeg','-loglevel','error','-nostdin']
    d=array.array('f',subprocess.check_output(proc+['-i',str(local),'-t',str(length+.2),'-af','highpass=f=26','-ar',str(rate),'-ac','2','-f','f32le','-']))
    peak=max(map(abs,d))
    onset=next(i for i,x in enumerate(d) if abs(x)>peak*.013)//2
    trim=max(0,onset-int(.002*rate))
    d=d[2*trim:2*(trim+int(rate*length))]
    # Loudness match from the early direct signal, retaining key and touch variation.
    size=min(len(d),int(.28*rate)*2)
    rms=math.sqrt(sum(x*x for x in d[:size])/size)
    target=min(1.18,.142*peak/max(rms,.00001)) if note else (.06 if art=='release' else .072)
    with tempfile.NamedTemporaryFile(suffix='.wav') as tmp:
        subprocess.run(proc+['-y','-f','f32le','-ar',str(rate),'-ac','2','-i','-','-af','volume='+str(.9/peak),
                          '-c:a','adpcm_ima_wav','-block_size','512','-bitexact',tmp.name],input=d.tobytes(),check=True)
        encoded=base64.b64encode(pathlib.Path(tmp.name).read_bytes()).decode()
    print(name,trim,round(peak,5),round(target,3),flush=True)
    return dict(key=key,art=art,velocity={2:.21,5:.39,8:.57,11:.75,15:.95}.get(v,.5),cents=tune[(key-21)//3] if note else 0,gain=round(target,4),data=encoded)
notes=[(key,v,'note') for key in range(24,100,3) for v in ([2,5,8,11,15] if 42<=key<=87 else [2,8,15])]
notes+=[(k,0,'release') for k in range(27,94,6)]+[(60,0,'down'),(60,0,'up')]
with concurrent.futures.ThreadPoolExecutor(5) as pool:
    bank=list(pool.map(take,notes))
out.write_text('// Salamander Grand Piano v3, Alexander Holm, CC BY 3.0. See docs/Recordings.md\nexport const grand = '+json.dumps(bank,separators=(',',':'))+'\n')
