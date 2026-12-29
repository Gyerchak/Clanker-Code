"""Render one MIDI part with trusted local VST3s or process audio. No Wine or GUI."""
import argparse, json, os, sys, tempfile
from pathlib import Path
import numpy as np
import mido
from pedalboard import load_plugin
from pedalboard.io import AudioFile

audio_home = os.environ.get("CLANKER_AUDIO_HOME", os.environ.get("ACODE_AUDIO_HOME"))
root = Path(audio_home if audio_home is not None else Path.home()/".local/share/clanker-code/tools/audio")/"vst3"
os.environ.setdefault("SURGE_DATA_HOME", str(root/"SurgeXTData"))
synths = {"js80p":"JS80P", "surge":"Surge XT"}
fxs = {"hall":"DragonflyHallReverb", "room":"DragonflyRoomReverb", "plate":"DragonflyPlateReverb",
       "early":"DragonflyEarlyReflections", "surge-fx":"Surge XT Effects"}
rate = 48000

def load(name):
    plugin = load_plugin(str(root/((synths | fxs)[name]+".vst3")))
    if plugin.is_instrument != (name in synths):
        raise ValueError(f"{name} has unexpected role")
    return plugin

def midi_part(file, part, tail):
    song = mido.MidiFile(file)
    if song.type == 2: raise ValueError("Convert to synchronized type 0 or 1 first")
    if part is not None and not 0 <= part < len(song.tracks): raise ValueError("Unknown MIDI track")
    if part is not None:
        for i, track in enumerate(song.tracks):
            if i == part: continue
            for j, msg in enumerate(track):
                if not msg.is_meta: track[j] = mido.MetaMessage('text', time=msg.time)
    seconds, notes = 0., []
    for msg in song:
        seconds += msg.time
        if not msg.is_meta and msg.type in ('note_on','note_off','control_change','pitchwheel'):
            notes.append((bytes(msg.bytes()),seconds))
    if not any((msg[0] & 240) == 144 and msg[2] for msg,_ in notes):
        raise ValueError("No notes in this part. Use --list to check track indexes.")
    if seconds > 600: raise ValueError("Render sections up to 10 minutes")
    return notes, seconds + tail

def check():
    for name in [*synths,*fxs]:
        p=load(name)
        if p.is_instrument:
            samples=p([(bytes([144,64,92]),0.),(bytes([128,64,0]),.6)], duration=1.,sample_rate=rate)
        else:
            x=np.zeros((2,rate),dtype=np.float32)
            x[:,400]=.4
            samples=p(x,rate)
        if not np.isfinite(samples).all() or np.max(np.abs(samples)) < .000001:
            raise ValueError(f"Bad output from {name}")
        print(json.dumps({"plugin":p.name,"type":"synth" if p.is_instrument else "effect","peak":float(np.max(np.abs(samples))) }),flush=True)
        del p

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input",type=Path,nargs="?")
    parser.add_argument("--out",type=Path)
    parser.add_argument("--list",action="store_true")
    parser.add_argument("--check",action="store_true")
    parser.add_argument("--track",type=int)
    parser.add_argument("--synth",choices=list(synths),default="js80p")
    parser.add_argument("--fx",choices=list(fxs),action="append",default=[])
    parser.add_argument("--tail",type=float,default=2)
    args=parser.parse_args()
    if args.check: return check()
    if not args.input: parser.error("Provide a MIDI or audio file")
    if args.list:
        for i,track in enumerate(mido.MidiFile(args.input).tracks):
            print(i,track.name,sum(m.type=="note_on" and m.velocity>0 for m in track),"notes")
        return
    if not args.out or args.out.suffix.lower()!=".wav" or not 0 <= args.tail <= 20: parser.error("Use --out NEW.wav and 0 to 20 tail seconds")
    if args.out.exists(): raise FileExistsError(args.out)
    if args.input.suffix.lower() in [".mid",".midi"]:
        events,duration=midi_part(args.input,args.track,args.tail)
        p=load(args.synth)
        data=p(events,duration=duration,sample_rate=rate,num_channels=2)
        del p
    else:
        with AudioFile(str(args.input)) as f:
            if f.duration>600 or f.num_channels>2: raise ValueError("Use mono or stereo clips up to 10 minutes")
            with f.resampled_to(rate) as r: data=r.read(int(round(f.duration*rate)))
        if data.shape[0]==1: data=np.repeat(data,2,axis=0)
        data=np.pad(data,((0,0),(0,round(rate*args.tail))))
    for fx in args.fx:
        p=load(fx)
        data=p(data,rate)
        del p
    peak=float(np.max(np.abs(data)))
    if not np.isfinite(data).all() or peak<1e-7: raise ValueError("Invalid or silent render")
    gain=min(1.,.86/peak)
    args.out.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.out.parent) as tmp:
        wav=Path(tmp)/"render.wav"
        with AudioFile(str(wav),"w",rate,2,bit_depth=24) as f: f.write(data*gain)
        os.link(wav,args.out)
    print(json.dumps({"wav":str(args.out),"rate":rate,"frames":data.shape[1],"trimDB":round(20*np.log10(gain),3)}))

if __name__=="__main__":
    try: main()
    except Exception as e: sys.exit(str(e))
