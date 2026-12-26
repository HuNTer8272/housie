"use client";

let ctx: AudioContext | null = null;

function audio() {
  if (typeof window === "undefined") return null;
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "triangle", gain = 0.12) {
  const a = audio();
  if (!a) return;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, a.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, a.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + start + dur);
  osc.connect(g).connect(a.destination);
  osc.start(a.currentTime + start);
  osc.stop(a.currentTime + start + dur + 0.05);
}

export const sfx = {
  /** tension 0-1: the chime climbs a little in pitch and gets snappier near the end. */
  call: (tension = 0) => {
    const up = 1 + 0.2 * tension;
    const gap = 0.08 - 0.03 * tension;
    tone(660 * up, 0, 0.12);
    tone(990 * up, gap, 0.18);
    if (tension >= 0.6) tone(1320 * up, gap * 2, 0.14, "triangle", 0.08);
  },
  mark: () => tone(520, 0, 0.07, "square", 0.05),
  prize: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.25)),
  bogey: () => {
    tone(220, 0, 0.25, "sawtooth", 0.08);
    tone(165, 0.2, 0.4, "sawtooth", 0.08);
  },
};

/** Reads the number aloud, a touch faster and higher as tension builds. */
export function speakCall(words: string, tension = 0) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(words);
  const voices = window.speechSynthesis.getVoices();
  u.voice = voices.find((v) => v.lang === "en-IN") ?? voices.find((v) => v.lang.startsWith("en")) ?? null;
  u.rate = 0.95 + 0.2 * tension;
  u.pitch = 1 + 0.15 * tension;
  window.speechSynthesis.speak(u);
}
