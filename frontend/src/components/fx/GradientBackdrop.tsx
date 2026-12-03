"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useFx } from "@/lib/use-fx";

// @shadergradient/react (ruucm/shadergradient) on top of react-three-fiber.
const Gradient = dynamic(
  async () => {
    const m = await import("@shadergradient/react");
    return function GradientScene() {
      return (
        <m.ShaderGradientCanvas
          style={{ position: "absolute", inset: 0 }}
          pixelDensity={1.2}
          fov={45}
        >
          <m.ShaderGradient
            type="plane"
            animate="on"
            uSpeed={0.1}
            uStrength={2.4}
            uDensity={1.2}
            uFrequency={5.5}
            color1="#0B3A46"
            color2="#1B7F8F"
            color3="#F7B500"
            grain="off"
            lightType="3d"
            brightness={1.15}
            reflection={0.1}
            cAzimuthAngle={180}
            cPolarAngle={90}
            cDistance={3.6}
            cameraZoom={1}
            positionX={0}
            positionY={0}
            positionZ={0}
            rotationX={0}
            rotationY={0}
            rotationZ={0}
          />
        </m.ShaderGradientCanvas>
      );
    };
  },
  { ssr: false },
);

/** Static poster always renders; the live shader fades in over it when allowed. */
export function GradientBackdrop({ className = "" }: { className?: string }) {
  const fx = useFx();
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);

  // Unmount the WebGL canvas when scrolled away so it frees its GPU context.
  useEffect(() => {
    if (!ref.current) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} aria-hidden className={`gradient-poster absolute inset-0 overflow-hidden ${className}`}>
      {fx && visible && <Gradient />}
    </div>
  );
}
