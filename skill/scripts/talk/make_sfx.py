"""숏폼용 효과음을 코드로 합성한다 (저작권 걱정 없음).
python make_sfx.py <출력폴더>  →  whoosh / pop / ding / riser / impact / click / tick / swipe / coin / cash .wav
"""
import sys, os, wave, numpy as np
SR = 48000
rng = np.random.default_rng(7)

def save(name, x):
    x = x / (np.max(np.abs(x)) + 1e-9) * 0.89
    fade = int(SR * 0.004)
    x[:fade] *= np.linspace(0, 1, fade); x[-fade:] *= np.linspace(1, 0, fade)
    st = np.stack([x, x], 1)
    with wave.open(os.path.join(out, name + ".wav"), "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((st * 32767).astype(np.int16).tobytes())

def t(d): return np.arange(int(SR * d)) / SR

def bandnoise(d, f0, f1, q=6.0):
    """시간에 따라 중심주파수가 f0→f1 로 움직이는 대역 잡음 (간단한 2차 공진필터)."""
    n = int(SR * d); x = rng.standard_normal(n); y = np.zeros(n)
    fc = np.geomspace(f0, f1, n); y1 = y2 = 0.0
    for i in range(n):
        w0 = 2 * np.pi * fc[i] / SR; a = np.sin(w0) / (2 * q)
        b0 = a; a0 = 1 + a; a1 = -2 * np.cos(w0); a2 = 1 - a
        yi = (b0 * x[i] - a1 * y1 - a2 * y2) / a0
        y[i] = yi; y2, y1 = y1, yi
    return y

def env(n, a, r, curve=3.0):
    e = np.ones(n); ai = max(1, int(n * a)); ri = max(1, int(n * r))
    e[:ai] = np.linspace(0, 1, ai) ** 2; e[-ri:] = np.linspace(1, 0, ri) ** curve
    return e

out = sys.argv[1] if len(sys.argv) > 1 else "."
os.makedirs(out, exist_ok=True)

# whoosh: 장면 전환 / 카드 등장
d = 0.45; x = bandnoise(d, 300, 4500, 2.5) * env(int(SR * d), 0.55, 0.45, 2); save("whoosh", x)
# swipe: 짧고 가벼운 슥
d = 0.22; x = bandnoise(d, 1500, 7000, 3) * env(int(SR * d), 0.3, 0.7, 2); save("swipe", x)
# pop: 자막/스티커 톡
tt = t(0.09); f = 900 * np.exp(-tt * 28) + 380; x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 45); save("pop", x)
# click: 체크/리스트 아이템
tt = t(0.035); x = (rng.standard_normal(len(tt)) * 0.5 + np.sin(2 * np.pi * 2400 * tt)) * np.exp(-tt * 160); save("click", x)
# tick: 숫자 카운트
tt = t(0.05); x = np.sin(2 * np.pi * 1800 * tt) * np.exp(-tt * 90); save("tick", x)
# ding: 핵심 포인트 / 정답
tt = t(1.1); x = sum(a * np.sin(2 * np.pi * 1318.5 * m * tt) * np.exp(-tt * (3.5 * m)) for m, a in [(1, 1), (2.01, .35), (3.0, .15), (4.2, .08)]); save("ding", x)
# riser: 반전·공개 직전 (1.2초 상승)
d = 1.2; tt = t(d); f = 200 * (6 ** (tt / d))
x = np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.5 + bandnoise(d, 400, 6000, 1.5) * 0.6
x *= (tt / d) ** 2.2; save("riser", x)
# impact: 훅 첫 화면 / 큰 글자 쾅
tt = t(0.7); f = 110 * np.exp(-tt * 6) + 42
x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 5.5) + bandnoise(0.7, 2500, 300, 1.2) * np.exp(-tt * 14) * 0.5
save("impact", x)
print("saved to", out, sorted(os.listdir(out)))

# coin: 동전 '띠링' (두 음이 빠르게 올라감 — 돈·이득·숫자 강조)
def bell(tt, f, decay):
    return sum(a * np.sin(2 * np.pi * f * m * tt) * np.exp(-tt * decay * m) for m, a in [(1, 1), (2.0, .3), (3.01, .12)])
tt = t(0.55); x = bell(tt, 987.8, 9) * (tt < 0.075)
x2 = np.zeros_like(tt); k = int(SR * 0.075); x2[k:] = bell(tt[:len(tt) - k], 1318.5, 7)
save("coin", x * 0.7 + x2)
# cash: 동전 여러 개 '찰랑' (돈 이야기 마무리)
tt = t(0.7); x = np.zeros_like(tt)
for j, (dt, f) in enumerate([(0, 2093), (0.05, 2637), (0.11, 2349), (0.16, 3136), (0.24, 2794)]):
    k = int(SR * dt); x[k:] += bell(tt[:len(tt) - k], f, 14) * (0.9 - j * 0.12)
x += rng.standard_normal(len(tt)) * np.exp(-tt * 30) * 0.15
save("cash", x)
