"use client";

import { useEffect, useRef } from "react";

type AdvertVideoProps = {
  src: string;
  title: string;
};

export function AdvertVideo({ src, title }: AdvertVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = true;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && entry.intersectionRatio >= 0.5) {
          void video.play().catch((error: unknown) => {
            if (error instanceof DOMException && error.name === "AbortError") {
              return;
            }
            console.warn("Advert video autoplay failed.", error);
          });
        } else {
          video.pause();
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(video);

    return () => {
      observer.disconnect();
      video.pause();
    };
  }, []);

  return (
    <video
      ref={videoRef}
      src={src}
      aria-label={title || "ShopNest promotion video"}
      controls
      muted
      playsInline
      preload="metadata"
      className="aspect-video w-full bg-ink object-cover"
    >
      Your browser does not support video playback.
    </video>
  );
}
