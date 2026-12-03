"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useFx } from "@/lib/use-fx";
import type { StoreCategory } from "@/lib/data";

// three.js and react-three-fiber only download on devices that will run the scene.
const MarketScene = dynamic(() => import("./MarketScene"), { ssr: false });

const AWNING = ["#F7B500", "#C2274B", "#1D8A9E", "#3D3FA8", "#E4572E", "#2E8B57"];

export function CategoryFlight({ categories }: { categories: StoreCategory[] }) {
  const fx = useFx();
  const n = Math.min(categories.length, 6);
  const wrap = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const [active, setActive] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!fx || !wrap.current) return;
    const el = wrap.current;
    const onScroll = () => {
      const r = el.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      const p = Math.min(1, Math.max(0, -r.top / total));
      progress.current = p;
      setActive(Math.round(p * (n - 1)));
    };
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: "100px" });
    io.observe(el);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => { io.disconnect(); window.removeEventListener("scroll", onScroll); };
  }, [fx, n]);

  const goTo = (i: number) => {
    const el = wrap.current;
    if (!el) return;
    const total = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: el.offsetTop + (total * i) / (n - 1), behavior: "smooth" });
  };

  // Static fallback: no WebGL, reduced motion, data saver, or still hydrating.
  if (!fx) {
    return (
      <section className="container-shell py-16">
        <h2 className="max-w-xl font-display text-3xl font-bold leading-tight">Walk the market by aisle</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {categories.slice(0, n).map((c, i) => (
            <Link key={c.id} href={`/category/${c.slug}`} className="group rounded-panel p-6 text-white transition hover:-translate-y-0.5" style={{ background: AWNING[i % AWNING.length], color: i === 0 ? "#0B1F26" : "#fff" }}>
              <h3 className="font-display text-xl font-bold">{c.name}</h3>
              <p className="mt-2 max-w-xs text-sm opacity-90">{c.description}</p>
            </Link>
          ))}
        </div>
      </section>
    );
  }

  const cat = categories[active];
  return (
    <section ref={wrap} style={{ height: `${n * 90 + 60}vh` }} aria-label="Browse categories" className="relative">
      <div className="sticky top-0 h-screen overflow-hidden bg-lagoon-900">
        {visible && <MarketScene categories={categories} n={n} progress={progress} visible />}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 p-4 sm:p-8">
          <div className="container-shell flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-end">
            <div className="glass pointer-events-auto max-w-md rounded-panel p-6" aria-live="polite">
              <h2 className="font-display text-2xl font-bold leading-tight">{cat.name}</h2>
              <p className="mt-2 text-white/85">{cat.description}</p>
              <Link href={`/category/${cat.slug}`} className="mt-4 inline-block rounded-full bg-danfo px-5 py-2.5 font-semibold text-ink transition hover:bg-danfo-600">
                Shop {cat.name}
              </Link>
            </div>
            <div className="glass pointer-events-auto flex gap-2 rounded-full p-2" role="group" aria-label="Jump to a category">
              {categories.slice(0, n).map((c, i) => (
                <button key={c.id} onClick={() => goTo(i)} aria-label={c.name} aria-current={i === active} className={`h-3 rounded-full transition-all ${i === active ? "w-9 bg-danfo" : "w-3 bg-white/60 hover:bg-white"}`} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
