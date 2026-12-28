"use client";

import { useEffect, useRef } from "react";

/** Progressive enhancement: all prices and content remain readable without JS. */
export function LandingMotion() {
  useEffect(() => {
    const root = document.querySelector(".ic-landing");
    if (!root || typeof IntersectionObserver === "undefined") return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const reveal = Array.from(root.querySelectorAll<HTMLElement>("[data-reveal]"));
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        if (!motion.matches) el.dataset.revealState = entry.isIntersecting ? "in" : "out";
        else el.removeAttribute("data-reveal-state");
      }
    }, { threshold: 0.04 });

    function updatePreference() {
      if (motion.matches) reveal.forEach((el) => el.removeAttribute("data-reveal-state"));
      else {
        for (const el of reveal) {
          const { top, bottom } = el.getBoundingClientRect();
          el.dataset.revealState = bottom > 0 && top < window.innerHeight ? "in" : "out";
        }
      }
    }
    updatePreference();
    reveal.forEach((el) => observer.observe(el));
    motion.addEventListener("change", updatePreference);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", updatePreference);
      reveal.forEach((el) => el.removeAttribute("data-reveal-state"));
    };
  }, []);

  return null;
}

/** Each mounted value observes its own viewport entry, including dynamic scroll scenes. */
export function CountUp({ value }: { value: string }) {
  const target = useRef<HTMLSpanElement>(null);
  const number = Number(value.replace(/\./g, "").replace(",", "."));
  useEffect(() => {
    const el = target.current;
    if (!el || !Number.isFinite(number) || typeof IntersectionObserver === "undefined") return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const digits = value.split(",")[1]?.length || 0;
    const formatter = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
    let frame = 0;
    function finish() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      if (el) el.textContent = value;
    }
    function count() {
      if (!el) return;
      finish();
      if (motion.matches) return;
      const start = performance.now();
      el.textContent = formatter.format(0);
      function draw(now: number) {
        if (!el) return;
        const elapsed = Math.min(1, Math.max(0, (now - start) / 780));
        const eased = 1 - Math.pow(1 - elapsed, 3);
        el.textContent = elapsed === 1 ? value : formatter.format(number * eased);
        frame = elapsed === 1 ? 0 : requestAnimationFrame(draw);
      }
      frame = requestAnimationFrame(draw);
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) count();
      else finish();
    }, { threshold: 0.04 });
    observer.observe(el);
    motion.addEventListener("change", finish);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", finish);
      finish();
    };
  }, [number, value]);

  if (!Number.isFinite(number)) return <>{value}</>;
  return (
    <span className="landing-count">
      <span className="sr-only">{value}</span>
      <span ref={target} aria-hidden="true" data-count-up={number}>{value}</span>
    </span>
  );
}

/** Animate monetary amounts within the existing plan text without changing wording. */
export function CurrencyText({ value }: { value: string }) {
  return <>{value.split(/(R\$\s*\d+(?:\.\d{3})*(?:,\d{2})?)/g).map((part, i) => {
    const match = part.match(/^(R\$\s*)(\d+(?:\.\d{3})*(?:,\d{2})?)$/);
    return match ? <span key={i}>{match[1]}<CountUp value={match[2]} /></span> : <span key={i}>{part}</span>;
  })}</>;
}
