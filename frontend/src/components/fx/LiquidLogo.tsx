"use client";

import { useEffect, useRef, useState } from "react";
import { LIQUID_FRAGMENT, LIQUID_VERTEX } from "./liquid-logo-shader";
import { useFx } from "@/lib/use-fx";

// Shader and parameter set from collidingScopes/liquid-logo, with a "chrome"
// style preset. The logo is drawn to a 2D canvas and used as the shape mask.
const P = {
  speed: 0.4, iterations: 15, scale: 3.12, dotFactor: 0.04, dotMultiplier: 0.21,
  vOffset: 5.1, intensityFactor: 0.07, expFactor: 0.2, noiseIntensity: 0.5,
  colorFactors: [1.1, 0.7, 0.9] as const, colorShift: 0.9,
  logoOpacity: 1, logoScale: 1, logoInteractStrength: 0.4,
};

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(s));
    return null;
  }
  return s;
}

type Props = { text: string; className?: string };

export function LiquidLogo({ text, className = "" }: Props) {
  const fx = useFx();
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!fx || !ref.current) return;
    const canvas = ref.current;
    let raf = 0;
    let dead = false;

    (async () => {
      try { await document.fonts.load('900 200px "Unbounded Variable"'); } catch {}
      if (dead) return;

      const W = 1600, H = 360;
      canvas.width = W; canvas.height = H;
      const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: false, antialias: true });
      if (!gl) return;

      // Wordmark -> texture (alpha channel is the shape).
      const t = document.createElement("canvas");
      t.width = W; t.height = H;
      const ctx = t.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      let size = 260;
      ctx.font = `900 ${size}px "Unbounded Variable", sans-serif`;
      while (ctx.measureText(text).width > W * 0.96 && size > 40) {
        size -= 8;
        ctx.font = `900 ${size}px "Unbounded Variable", sans-serif`;
      }
      ctx.fillText(text, W / 2, H / 2 + size * 0.04);

      const vs = compile(gl, gl.VERTEX_SHADER, LIQUID_VERTEX);
      const fs = compile(gl, gl.FRAGMENT_SHADER, LIQUID_FRAGMENT);
      if (!vs || !fs) return;
      const prog = gl.createProgram()!;
      gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
      gl.useProgram(prog);

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, "aVertexPosition");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, t);

      const u = (n: string) => gl.getUniformLocation(prog, n);
      gl.viewport(0, 0, W, H);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      const start = performance.now();
      let visible = true;
      const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
      io.observe(canvas);

      const draw = () => {
        raf = requestAnimationFrame(draw);
        if (!visible || document.hidden) return;
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(u("u_resolution"), W, H);
        gl.uniform1f(u("u_time"), (performance.now() - start) / 1000);
        gl.uniform1f(u("u_speed"), P.speed);
        gl.uniform1f(u("u_iterations"), P.iterations);
        gl.uniform1f(u("u_scale"), P.scale);
        gl.uniform1f(u("u_dotFactor"), P.dotFactor);
        gl.uniform1f(u("u_vOffset"), P.vOffset);
        gl.uniform1f(u("u_intensityFactor"), P.intensityFactor);
        gl.uniform1f(u("u_expFactor"), P.expFactor);
        gl.uniform3f(u("u_colorFactors"), ...P.colorFactors);
        gl.uniform1f(u("u_colorShift"), P.colorShift);
        gl.uniform1f(u("u_dotMultiplier"), P.dotMultiplier);
        gl.uniform1f(u("u_noiseIntensity"), P.noiseIntensity);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(u("u_logoTexture"), 0);
        gl.uniform1f(u("u_logoOpacity"), P.logoOpacity);
        gl.uniform1f(u("u_logoScale"), P.logoScale);
        gl.uniform1f(u("u_logoAspectRatio"), W / H);
        gl.uniform1f(u("u_logoInteractStrength"), P.logoInteractStrength);
        gl.uniform1i(u("u_logoBlendMode"), 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };
      draw();
      setReady(true);
    })();

    return () => { dead = true; cancelAnimationFrame(raf); };
  }, [fx, text]);

  return (
    <div className={`relative ${className}`} style={{ aspectRatio: "1600 / 360", containerType: "inline-size" }}>
      {/* Text fallback: shown until (or instead of) the shader wordmark. */}
      <span
        className={`absolute inset-0 flex items-center justify-center font-display font-black leading-none tracking-tight text-white transition-opacity duration-700 ${ready ? "opacity-0" : "opacity-100"}`}
        style={{ fontSize: "12.4cqw" }}
      >
        {text}
      </span>
      <canvas ref={ref} aria-hidden className={`absolute inset-0 h-full w-full transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`} />
    </div>
  );
}
