"use client";

import { useEffect } from "react";

/** Progressive enhancement: all prices and content remain readable without JS. */
export function LandingMotion() {
  useEffect(() => {
    const root = document.querySelector(".ic-landing");
    if (!root || typeof IntersectionObserver === "undefined") return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const reveal = Array.from(root.querySelectorAll<HTMLElement>("[data-reveal]"));
    const amounts = Array.from(root.querySelectorAll<HTMLElement>("[data-count-up]"));
    const frames = new Map<HTMLElement, number>();
    const originals = new Map(amounts.map((el) => [el, el.textContent || ""]));

    function cancel(el: HTMLElement) {
      const id = frames.get(el);
      if (id !== undefined) cancelAnimationFrame(id);
      frames.delete(el);
    }
    function finish(el: HTMLElement) {
      cancel(el);
      el.textContent = originals.get(el) || "";
    }
    function count(el: HTMLElement) {
      cancel(el);
      const value = Number(el.dataset.countUp);
      if (!Number.isFinite(value) || motion.matches) {
        finish(el);
        return;
      }
      const digits = (originals.get(el) || "").split(",")[1]?.length || 0;
      const formatter = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
      const start = performance.now();
      const frame = (now: number) => {
        const elapsed = Math.max(0, Math.min((now - start) / 780, 1));
        const eased = 1 - Math.pow(1 - elapsed, 3);
        el.textContent = elapsed === 1 ? originals.get(el) || "" : formatter.format(value * eased);
        if (elapsed < 1) frames.set(el, requestAnimationFrame(frame));
        else frames.delete(el);
      };
      el.textContent = formatter.format(0);
      frames.set(el, requestAnimationFrame(frame));
    }

    // Reset on every exit so each entrance in either scroll direction animates again.
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        if (el.hasAttribute("data-reveal")) {
          if (!motion.matches) el.dataset.revealState = entry.isIntersecting ? "in" : "out";
          else el.removeAttribute("data-reveal-state");
        }
        if (el.hasAttribute("data-count-up")) {
          if (entry.isIntersecting) count(el);
          else finish(el);
        }
      }
    }, { threshold: 0.04 });

    function updatePreference() {
      if (motion.matches) {
        reveal.forEach((el) => el.removeAttribute("data-reveal-state"));
        amounts.forEach(finish);
      } else {
        for (const el of reveal) {
          const { top, bottom } = el.getBoundingClientRect();
          el.dataset.revealState = bottom > 0 && top < window.innerHeight ? "in" : "out";
        }
      }
    }
    updatePreference();
    [...reveal, ...amounts].forEach((el) => observer.observe(el));
    motion.addEventListener("change", updatePreference);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", updatePreference);
      reveal.forEach((el) => el.removeAttribute("data-reveal-state"));
      amounts.forEach(finish);
    };
  }, []);

  return null;
}

/** Price text is stable for screen readers; only the visual copy counts. */
export function CountUp({ value }: { value: string }) {
  const number = Number(value.replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(number)) return <>{value}</>;
  return (
    <span className="landing-count">
      <span className="sr-only">{value}</span>
      <span aria-hidden="true" data-count-up={number}>{value}</span>
    </span>
  );
}


/** Animate monetary amounts within the existing plan text without changing wording. */
export function CurrencyText({ value }: { value: string }) {
  return <>{value.split(/(R\$\s*[\d.]+(?:,\d{2})?)/g).map((part, i) => {
    const match = part.match(/^(R\$\s*)([\d.]+(?:,\d{2})?)$/);
    return match ? <span key={i}>{match[1]}<CountUp value={match[2]} /></span> : <span key={i}>{part}</span>;
  })}</>;
}
