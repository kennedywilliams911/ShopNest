"use client";

import { useEffect, useState } from "react";

export function useImageSlideshow(slideCount: number) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);

  useEffect(() => {
    if (slideCount < 2 || !isPlaying) return;

    const intervalId = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % slideCount);
    }, 4000);
    return () => window.clearInterval(intervalId);
  }, [isPlaying, slideCount]);

  useEffect(() => {
    setActiveIndex((current) => (slideCount ? current % slideCount : 0));
  }, [slideCount]);

  return { activeIndex, setActiveIndex, isPlaying, setIsPlaying };
}
