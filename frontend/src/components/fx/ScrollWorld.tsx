"use client";

import { useEffect, useRef } from "react";
import type { WorldConfig } from "@/lib/world.config";

declare global {
  interface Window {
    mountScrollWorld?: (el: HTMLElement, config: WorldConfig) => void;
  }
}

/** Mounts the portable scrub engine from oso95/scroll-world. */
export function ScrollWorld({ config }: { config: WorldConfig }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const s = document.createElement("script");
    s.src = "/vendor/scroll-world/scrub-engine.js";
    s.onload = () => window.mountScrollWorld?.(el, config);
    document.head.appendChild(s);
    return () => { s.remove(); };
  }, [config]);

  return <div ref={ref} />;
}
