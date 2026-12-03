"use client";

import { useEffect, useState } from "react";

type NetInfo = { saveData?: boolean; effectiveType?: string };

/**
 * Decides whether heavy WebGL effects should run. Starts false so the server
 * render and first paint use the static fallbacks, then switches on only for
 * capable, motion-tolerant devices that are not on a data-saver or 2G link.
 */
export function useFx(): boolean {
  const [on, setOn] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const conn = (navigator as Navigator & { connection?: NetInfo }).connection;
    const slow = !!conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType ?? "");
    const weak = (navigator.hardwareConcurrency ?? 8) < 4;

    let webgl = false;
    try {
      const c = document.createElement("canvas");
      webgl = !!(c.getContext("webgl2") || c.getContext("webgl"));
    } catch {
      webgl = false;
    }

    setOn(!reduce && !slow && !weak && webgl);
  }, []);

  return on;
}
