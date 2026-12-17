"""Cut Realistic mode's radio clips from NASA's Apollo 11 air-to-ground recording (public domain).

Source: a11a1023114-4746.mp3 from the Apollo Lunar Surface Journal (Apollo 11 landing page), which runs from
102:31:14 to 102:47:46 ground elapsed time. Download it once:
  curl -o a11a1023114-4746.mp3 https://www.apollojournals.org/alsj/a11/a11a1023114-4746.mp3
Then: python tools/rover/cut_radio_clips.py a11a1023114-4746.mp3
Needs ffmpeg. Times below are seconds into that file (the file runs ~2.2 s ahead of the transcript times).
If a clip starts or ends in the wrong place, adjust its numbers here and run again.
"""
import os, subprocess, sys

CLIPS = {
    # id: (start s, end s, transcript line)
    'goLanding': (654.2, 656.7, "Duke 102:42:08 - Eagle, Houston. You're Go for landing. Over."),
    'goAck':     (660.5, 663.1, 'Aldrin 102:42:17 - Roger. Understand. Go for landing.'),
    'alarm1201': (667.5, 669.7, 'Armstrong 102:42:24 - 1201.'),
    'go1201':    (670.8, 681.0, "Duke 102:42:25 - Roger. 1201 alarm. We're Go. Same type. We're Go."),
    'go1202':    (701.2, 704.0, 'Duke 102:42:5x - Roger. 1202. We copy it.'),
    'quantity':  (810.2, 813.3, 'Aldrin 102:44:45 - Five percent. Quantity light.'),
    'sixty':     (825.3, 827.1, 'Duke 102:45:02 - 60 seconds.'),
    'thirty':    (854.2, 856.1, 'Duke 102:45:31 - 30 seconds.'),
    'contact':   (863.1, 864.5, 'Aldrin 102:45:40 - Contact light.'),
    'shutdown':  (866.5, 867.7, 'Armstrong 102:45:43 - Shutdown.'),
    'landed':    (886.1, 890.0, 'Armstrong 102:45:58 - Houston, Tranquility Base here. The Eagle has landed.'),
    'reply':     (889.9, 896.1, 'Duke 102:46:06 - Roger, Twan... Tranquility, we copy you on the ground...'),
}

def main(src, out='static/rover/realistic/audio'):
    os.makedirs(out, exist_ok=True)
    for cid, (a, b, _) in CLIPS.items():
        d = b - a
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{a}', '-t', f'{d}', '-i', src,
                        '-af', f'highpass=f=250,lowpass=f=3400,afade=t=in:d=0.05,afade=t=out:st={d - 0.12:.2f}:d=0.12',
                        '-ac', '1', '-ar', '22050', '-b:a', '48k', os.path.join(out, cid + '.mp3')], check=True)
        print(cid, f'{d:.1f}s')

if __name__ == '__main__':
    main(*sys.argv[1:])
