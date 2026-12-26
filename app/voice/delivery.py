"""Local measurements and dynamics for short voice turns."""
import numpy as np


def measure(samples, words, rate=16000):
    """Report acoustic cues, without classifying a speaker or their feelings."""
    audio = np.asarray(samples, dtype=np.float32)
    hop = rate // 50
    if len(audio) < hop * 12:
        return None
    frames = audio[:len(audio) // hop * hop].reshape(-1, hop)
    rms = np.sqrt(np.mean(frames * frames, axis=1))
    threshold = max(0.002, np.percentile(rms, 95) * 0.1)
    active = np.flatnonzero(rms >= threshold)
    if len(active) < 8:
        return None
    duration = (active[-1] - active[0] + 1) / 50
    cues = {
        "pauses": int(np.sum(np.diff(active) > 15)),
        "level": round(20 * np.log10(np.median(rms[active]))),
    }
    third = len(active) // 3
    delta = 20 * np.log10(np.median(rms[active[-third:]]) / np.median(rms[active[:third]]))
    if duration >= 1 and abs(delta) >= 6:
        cues["levelChange"] = "louder ending" if delta > 0 else "quieter ending"
    if words >= 4 and duration >= 2:
        cues["wpm"] = round(words * 60 / duration)

    # Sample at most 60 voiced regions. Ignore weak or ambiguous periods.
    pitch = []
    for index in active[::max(1, (len(active) + 59) // 60)]:
        frame = frames[index:index + 2].reshape(-1)
        if len(frame) < 2 * hop:
            continue
        frame = frame - frame.mean()
        ac = np.correlate(frame, frame, mode="full")[len(frame)-1:]
        low = rate // 400
        lag = low + np.argmax(ac[low:rate // 70])
        if ac[0] > 0 and ac[lag] / ac[0] >= 0.55:
            pitch.append(rate / lag)
    if len(pitch) >= 8:
        count = len(pitch) // 3
        shift = 12 * np.log2(np.median(pitch[-count:]) / np.median(pitch[:count]))
        if abs(shift) <= 10:
            cues["pitch"] = "rising" if shift > 1.5 else "falling" if shift < -1.5 else "steady"
    return cues


def gain(samples, volume):
    """Apply one bounded gain per take and keep peaks below full scale."""
    peak = float(np.max(np.abs(samples), initial=0))
    return samples * min(max(0, min(1.5, float(volume))), 0.99 / max(peak, 1e-8))
