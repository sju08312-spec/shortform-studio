"""무료(저작권 없는) 배경음악을 코드로 합성 — 숏폼스튜디오/소리/bgm_*.wav
  bgm_로파이정보.wav   82bpm 로파이 (Rhodes 코드 + 부드러운 드럼 + 바이닐 잡음) — 정보형 기본
  bgm_밝은정보.wav     112bpm 경쾌 (플럭 아르페지오 + 킥·클랩) — 빠른 정보형
  bgm_잔잔스토리.wav   68bpm 잔잔 (패드 + 피아노, 드럼 없음) — 스토리텔링형
토킹헤드 뒤에 작게(볼륨 0.05~0.08) 까는 용도. 영상에서는 반복 재생됨.
"""
import os, sys, wave
import numpy as np

SR = 44100
rng = np.random.default_rng(3)
import sys as _s; from pathlib import Path as _P; _s.path.insert(0, str(_P(__file__).resolve().parent.parent))
import studio_paths as SP   # PC마다 다른 경로 (~/.shortform-studio.json)
OUT = str(SP.SOUND)


def n2f(n):  # MIDI → Hz
    return 440.0 * 2 ** ((n - 69) / 12)


def env(L, a=0.01, d=0.3, s=0.6, r=0.3):
    n = int(L * SR); e = np.ones(n)
    A, D, R = int(a * SR), int(d * SR), int(r * SR)
    if A: e[:A] = np.linspace(0, 1, A)
    if D: e[A:A + D] = np.linspace(1, s, min(D, n - A))[:len(e[A:A + D])]
    e[A + D:] = s
    if R and n > R: e[-R:] *= np.linspace(1, 0, R)
    return e


def rhodes(f, L):
    t = np.arange(int(L * SR)) / SR
    x = np.sin(2 * np.pi * f * t + 0.6 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t * 3)) + 0.25 * np.sin(2 * np.pi * f * 3 * t) * np.exp(-t * 6)
    return x * env(L, 0.005, 0.8, 0.35, 0.25) * (1 + 0.15 * np.sin(2 * np.pi * 4.5 * t))


def pluck(f, L):
    t = np.arange(int(L * SR)) / SR
    x = sum(np.sin(2 * np.pi * f * k * t) / k ** 1.4 for k in range(1, 7))
    return x * np.exp(-t * 7)


def pad(f, L):
    t = np.arange(int(L * SR)) / SR
    x = sum(np.sin(2 * np.pi * f * (1 + dt) * t) for dt in (-0.004, 0, 0.005)) / 3
    return x * env(L, 0.8, 0.5, 0.8, 0.9)


def piano(f, L):
    t = np.arange(int(L * SR)) / SR
    x = np.sin(2 * np.pi * f * t) + 0.4 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t * 4) + 0.15 * np.sin(2 * np.pi * 3 * f * t) * np.exp(-t * 8)
    return x * np.exp(-t * 1.6)


def kick(L=0.35, soft=1.0):
    t = np.arange(int(L * SR)) / SR
    f = 50 + 90 * np.exp(-t * 30)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9) * soft


def snare(L=0.25):
    t = np.arange(int(L * SR)) / SR
    nz = rng.standard_normal(len(t))
    nz = np.convolve(nz, [1, -0.9], "same")
    return (nz * 0.5 + np.sin(2 * np.pi * 190 * t) * 0.4) * np.exp(-t * 18)


def hat(L=0.06):
    t = np.arange(int(L * SR)) / SR
    nz = np.diff(rng.standard_normal(len(t) + 1))
    return nz * np.exp(-t * 70) * 0.25


def place(buf, x, at, g=1.0):
    i = int(at * SR)
    j = min(len(buf), i + len(x))
    if i < len(buf):
        buf[i:j] += x[: j - i] * g


def reverb(x, mix=0.25):
    y = x.copy()
    for d, g in ((0.031, .5), (0.047, .4), (0.071, .3), (0.113, .22), (0.161, .15)):
        k = int(d * SR); y[k:] += x[:-k] * g * mix * 2
    return y


def save(name, x):
    x = x / (np.max(np.abs(x)) + 1e-9) * 0.85
    fade = int(SR * 0.02); x[:fade] *= np.linspace(0, 1, fade); x[-fade:] *= np.linspace(1, 0, fade)
    st = np.stack([x, x], 1)
    p = os.path.join(OUT, name)
    with wave.open(p, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((st * 32767).astype(np.int16).tobytes())
    print("saved", p, f"{len(x)/SR:.1f}s")


# 코드 진행 (MIDI 음)
PROG_LOFI = [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65]]   # Cmaj7 Am7 Fmaj7 G7
PROG_UP = [[62, 66, 69], [59, 62, 66], [55, 59, 62], [57, 61, 64]]                    # D Bm G A
PROG_STORY = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]                 # Am F C G


def lofi(bars=16, bpm=82):
    beat = 60 / bpm; L = bars * 4 * beat
    buf = np.zeros(int(L * SR) + SR)
    for b in range(bars):
        t0 = b * 4 * beat; ch = PROG_LOFI[b % 4]
        for i, n in enumerate(ch):
            place(buf, rhodes(n2f(n), 4 * beat * 0.98), t0 + i * 0.012, 0.22)
        place(buf, rhodes(n2f(ch[0] - 24), 4 * beat), t0, 0.35)
        for k in range(4):
            if k in (0, 2): place(buf, kick(soft=0.9), t0 + k * beat, 0.7 if k == 0 else 0.5)
            if k in (1, 3): place(buf, snare(), t0 + k * beat, 0.25)
            for h in (0, 1):
                place(buf, hat(), t0 + k * beat + h * beat * 0.58, 0.5 if h == 0 else 0.3)   # 스윙
    buf += rng.standard_normal(len(buf)) * 0.004   # 바이닐 잡음
    save("bgm_로파이정보.wav", reverb(buf[: int(L * SR)], 0.2))


def upbeat(bars=16, bpm=112):
    beat = 60 / bpm; L = bars * 4 * beat
    buf = np.zeros(int(L * SR) + SR)
    for b in range(bars):
        t0 = b * 4 * beat; ch = PROG_UP[b % 4]
        arp = ch + [ch[1] + 12, ch[0] + 12, ch[2], ch[1], ch[0] + 12]
        for k in range(8):
            place(buf, pluck(n2f(arp[k % len(arp)] + 12), beat * 0.6), t0 + k * beat / 2, 0.18)
        place(buf, pad(n2f(ch[0] - 12), 4 * beat), t0, 0.18)
        for k in range(4):
            place(buf, kick(soft=1.0), t0 + k * beat, 0.6)
            if k in (1, 3): place(buf, snare(0.18), t0 + k * beat, 0.22)
            place(buf, hat(), t0 + k * beat + beat / 2, 0.45)
    save("bgm_밝은정보.wav", reverb(buf[: int(L * SR)], 0.15))


def story(bars=12, bpm=68):
    beat = 60 / bpm; L = bars * 4 * beat
    buf = np.zeros(int(L * SR) + SR)
    for b in range(bars):
        t0 = b * 4 * beat; ch = PROG_STORY[b % 4]
        for n in ch:
            place(buf, pad(n2f(n), 4 * beat * 1.02), t0, 0.16)
        mel = [ch[2] + 12, ch[1] + 12, ch[0] + 12, ch[1] + 12]
        for k, n in enumerate(mel):
            place(buf, piano(n2f(n), beat * 1.5), t0 + k * beat, 0.2 if k else 0.26)
        place(buf, pad(n2f(ch[0] - 24), 4 * beat), t0, 0.22)
    save("bgm_잔잔스토리.wav", reverb(buf[: int(L * SR)], 0.35))


if __name__ == "__main__":
    lofi(); upbeat(); story()
