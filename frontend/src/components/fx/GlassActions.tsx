"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useFx } from "@/lib/use-fx";

type Action = { label: string; href: string };

declare global {
  interface Window {
    LiquidGlass?: { Container: any; Button: any };
    html2canvas?: unknown;
  }
}

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    if (document.querySelector(`script[data-lg="${src}"]`)) return resolve();
    const s = document.createElement("script");
    s.src = src;
    s.dataset.lg = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(s);
  });
}

/**
 * Call-to-action buttons drawn by dashersw/liquid-glass-js (WebGL refraction).
 * Real links always stay in the DOM for keyboard, screen-reader and no-JS use.
 */
export function GlassActions({ actions }: { actions: Action[] }) {
  const fx = useFx();
  const router = useRouter();
  const host = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!fx || !host.current) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const el = host.current;
    const created: { element: HTMLElement }[] = [];

    (async () => {
      try {
        if (!document.querySelector('link[data-lg-css]')) {
          const l = document.createElement("link");
          l.rel = "stylesheet";
          l.href = "/vendor/liquid-glass/glass.css";
          l.dataset.lgCss = "1";
          document.head.appendChild(l);
        }
        window.html2canvas = (await import("html2canvas")).default;
        await loadScript("/vendor/liquid-glass/container.js");
        await loadScript("/vendor/liquid-glass/button.js");
        // Let fonts and the poster gradient settle before the page snapshot.
        await document.fonts.ready;
        timer = setTimeout(() => {
          if (cancelled || !window.LiquidGlass) return;
          const { Button } = window.LiquidGlass;
          actions.forEach((a, i) => {
            const b = new Button({
              text: a.label,
              size: 22,
              type: "pill",
              tintOpacity: i === 0 ? 0.35 : 0.15,
              onClick: () => router.push(a.href),
            });
            created.push(b);
            el.appendChild(b.element);
          });
          setActive(true);
        }, 900);
      } catch (e) {
        console.warn("Liquid glass unavailable, using fallback links.", e);
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      created.forEach((b) => b.element.remove());
      const C = window.LiquidGlass?.Container;
      if (C) {
        C.instances = [];
        C.pageSnapshot = null;
        C.isCapturing = false;
        C.waitingForSnapshot = [];
      }
      setActive(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fx]);

  return (
    <div className="relative flex flex-wrap items-center gap-3">
      <div ref={host} className="flex flex-wrap items-center gap-3 empty:hidden" />
      <div className={active ? "sr-only focus-within:not-sr-only" : "flex flex-wrap items-center gap-3"}>
        {actions.map((a, i) => (
          <Link
            key={a.href}
            href={a.href}
            className={
              i === 0
                ? "rounded-full bg-danfo px-6 py-3 font-semibold text-ink transition hover:bg-danfo-600"
                : "glass rounded-full px-6 py-3 font-semibold"
            }
          >
            {a.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
