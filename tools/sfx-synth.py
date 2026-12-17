# Makes Clunker Dash's own synthesized sound effects (no samples, so no license to track): python3 tools/sfx-synth.py
# Writes sfx/<name>.mp3 (mono, 44.1 kHz, 64 kb/s) through ffmpeg. Each one is short and soft-edged, made to sit under
# the music on a TV speaker. Change a recipe here and run it again rather than editing the mp3s.
import numpy as np, subprocess, os, sys
R = 44100
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sfx')
rng = np.random.default_rng(7)
def t_(sec): return np.arange(int(R * sec)) / R
def env(n, a=.004, d=.2, t=None):  # quick attack, exponential decay (d: seconds to fall to 1/e)
    t = np.arange(n) / R if t is None else t
    return np.minimum(1, t / a) * np.exp(-t / d)
def sweep(f0, f1, sec, curve=1.0):  # a sine whose pitch glides from f0 to f1
    t = t_(sec); f = f0 + (f1 - f0) * (t / sec) ** curve
    return np.sin(2 * np.pi * np.cumsum(f) / R)
def lowpass(x, fc):
    a = np.exp(-2 * np.pi * fc / R); y = np.empty_like(x); s = 0.0
    for i, v in enumerate(x): s = (1 - a) * v + a * s; y[i] = s
    return y
def highpass(x, fc): return x - lowpass(x, fc)
def bell(f, sec, d=.35, bright=.5):  # a struck bell / glockenspiel: a tone and its inharmonic partners
    t = t_(sec); return env(len(t), .002, d) * (np.sin(2*np.pi*f*t) + bright * .5 * np.sin(2*np.pi*f*2.76*t) * np.exp(-t/(d*.4)) + bright * .25 * np.sin(2*np.pi*f*5.4*t) * np.exp(-t/(d*.2)))
def at(total, parts):  # mix [(start seconds, signal), ...] into total seconds
    y = np.zeros(int(R * total))
    for s, x in parts:
        i = int(R * s); n = min(len(x), len(y) - i); y[i:i+n] += x[:n]
    return y
def note(n): return 440 * 2 ** ((n - 69) / 12)  # MIDI number -> Hz
def soft_square(f, sec, d):  # a mellow square-ish tone (a few odd harmonics), for the fanfare
    t = t_(sec); w = sum(np.sin(2*np.pi*f*k*t) / k for k in (1, 3, 5, 7))
    return w * env(len(t), .01, d)
def save(name, x, peak=.89):
    x = x / (np.max(np.abs(x)) or 1) * peak
    n = int(R * .006); x[-n:] *= np.linspace(1, 0, n)  # no click at the end
    pcm = (x * 32767).astype('<i2').tobytes()
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(R), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '64k', os.path.join(OUT, name + '.mp3')], input=pcm, check=True)
    print(name, round(len(x) / R, 2), 's')

# bonk: a hollow plastic cone knocked over: a falling knock, a short rattle, a little hollow ring
t = t_(.32)
knock = sweep(520, 190, .32, .5) * env(len(t), .002, .06)
hollow = np.sin(2*np.pi*880*t) * env(len(t), .002, .05) * .35
rattle = highpass(rng.standard_normal(len(t)), 1500) * env(len(t), .001, .025) * .5
save('bonk', knock + hollow + rattle)

# crash: a dull thump, crunchy noise and a couple of tinny clangs (cartoon, not scary)
t = t_(.7)
thump = sweep(110, 45, .7, .6) * env(len(t), .003, .12)
crunch = lowpass(rng.standard_normal(len(t)), 2500) * env(len(t), .002, .09) * 1.2
clang = sum(np.sin(2*np.pi*f*t) * env(len(t), .002, d) * g for f, d, g in ((523, .25, .25), (1187, .18, .18), (2011, .12, .12)))
save('crash', thump + crunch + clang)

# land: the car coming down on its springs: a low thud and a soft squeak of the suspension
t = t_(.35)
thud = sweep(95, 42, .35, .7) * env(len(t), .004, .09)
dust = lowpass(rng.standard_normal(len(t)), 600) * env(len(t), .003, .05) * .8
squeak = np.sin(2*np.pi*np.cumsum(1300 + 250*np.sin(2*np.pi*9*t))/R) * env(len(t), .03, .06) * .07
save('land', thud + dust + squeak, peak=.8)

# chime: a part found, a bonus, a road opening: a quick rising sparkle on a glockenspiel
save('chime', at(.9, [(i * .065, bell(note(n), .8, .3)) for i, n in enumerate((76, 80, 83, 88))]), peak=.75)

# buy: the garage's cash register: a short metal 'cha' then two bright bells ('ching')
t = t_(.12)
cha = highpass(rng.standard_normal(len(t)), 3000) * env(len(t), .001, .03)
save('buy', at(.75, [(0, cha * .6), (.05, bell(note(84), .7, .28, .8)), (.11, bell(note(91), .64, .3, .8))]), peak=.75)

# nope: not enough coins: two low soft boops going down
save('nope', at(.32, [(0, soft_square(note(55), .14, .05)), (.13, soft_square(note(50), .18, .06))]), peak=.55)

# tick: moving between menu buttons: a tiny wooden tick
t = t_(.05)
save('tick', (np.sin(2*np.pi*1900*t) + .5 * np.sin(2*np.pi*3100*t)) * env(len(t), .0008, .008), peak=.5)

# coins: the end card's coin count: a run of quick coin blips climbing
blip = lambda f: bell(f, .2, .07, .3)
save('coins', at(.75, [(i * .06, blip(note(n))) for i, n in enumerate((84, 86, 88, 89, 91, 93, 96))]), peak=.7)

# fanfare: road complete, new best, the car built: a short brassy 'ta-da'
save('fanfare', at(1.3, [(0, soft_square(note(72), .14, .08)), (.12, soft_square(note(76), .14, .08)), (.24, soft_square(note(79), .14, .08)),
                         (.38, soft_square(note(84), .9, .35) + .6 * soft_square(note(76), .9, .35) + .5 * soft_square(note(79), .9, .35))]), peak=.7)
