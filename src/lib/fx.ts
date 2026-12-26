"use client";

const COLORS = ["#d8262c", "#f3922b", "#f9e04a", "#1c9d55", "#1f5aa8", "#d23a8c", "#9fd8f4", "#fffcf1"];

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Paper confetti from the top of the screen. Pure DOM + CSS, cleans itself up. */
export function confetti(pieces = 90) {
  if (typeof document === "undefined" || reducedMotion()) return;
  const layer = document.createElement("div");
  layer.className = "confetti";
  layer.setAttribute("aria-hidden", "true");
  for (let i = 0; i < pieces; i++) {
    const p = document.createElement("i");
    const size = 6 + Math.random() * 8;
    p.style.left = `${Math.random() * 100}vw`;
    p.style.width = `${size}px`;
    p.style.height = `${size * (0.4 + Math.random() * 0.8)}px`;
    p.style.background = COLORS[i % COLORS.length];
    p.style.setProperty("--dx", `${(Math.random() - 0.5) * 240}px`);
    p.style.setProperty("--rot", `${(Math.random() - 0.5) * 1440}deg`);
    p.style.animationDuration = `${1.6 + Math.random() * 1.6}s`;
    p.style.animationDelay = `${Math.random() * 0.35}s`;
    layer.appendChild(p);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 3800);
}

/** Shake an element once (used when you get sent to jail). */
export function shake(el: Element | null) {
  if (!el || reducedMotion()) return;
  el.classList.remove("shake");
  void (el as HTMLElement).offsetWidth; // restart the animation
  el.classList.add("shake");
  setTimeout(() => el.classList.remove("shake"), 600);
}
