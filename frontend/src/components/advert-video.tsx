"use client";

import { useEffect, useRef } from "react";

const advertVideos = new Set<HTMLVideoElement>();
let audibleAdvertVideo: HTMLVideoElement | null = null;

function makeAdvertVideoAudible(video: HTMLVideoElement) {
  audibleAdvertVideo = video;
  for (const otherVideo of advertVideos) {
    if (otherVideo !== video) otherVideo.muted = true;
  }
  video.muted = false;
}

function muteAdvertVideo(video: HTMLVideoElement) {
  video.muted = true;
  if (audibleAdvertVideo === video) audibleAdvertVideo = null;
}

type AdvertVideoProps = {
  src: string;
  title: string;
};

export function AdvertVideo({ src, title }: AdvertVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const isVisibleRef = useRef(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = true;
    advertVideos.add(video);
    const handlePlay = () => {
      if (!video.muted) makeAdvertVideoAudible(video);
    };
    const handleVolumeChange = () => {
      if (!video.muted) {
        makeAdvertVideoAudible(video);
      } else if (audibleAdvertVideo === video) {
        audibleAdvertVideo = null;
      }
    };
    const handleClick = () => {
      if (video.paused) {
        makeAdvertVideoAudible(video);
      }
    };
    video.addEventListener("play", handlePlay);
    video.addEventListener("volumechange", handleVolumeChange);
    video.addEventListener("click", handleClick);

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && entry.intersectionRatio >= 0.5) {
          isVisibleRef.current = true;
          makeAdvertVideoAudible(video);
          void video.play().catch(async (error: unknown) => {
            if (error instanceof DOMException && error.name === "AbortError") {
              return;
            }
            if (
              error instanceof DOMException &&
              error.name === "NotAllowedError"
            ) {
              muteAdvertVideo(video);
              try {
                if (isVisibleRef.current) await video.play();
              } catch (fallbackError: unknown) {
                if (
                  fallbackError instanceof DOMException &&
                  fallbackError.name === "AbortError"
                ) {
                  return;
                }
                console.warn("Advert video autoplay failed.", fallbackError);
              }
              return;
            }
            console.warn("Advert video autoplay failed.", error);
          });
        } else {
          isVisibleRef.current = false;
          video.pause();
          muteAdvertVideo(video);
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(video);

    return () => {
      observer.disconnect();
      video.pause();
      muteAdvertVideo(video);
      advertVideos.delete(video);
      video.removeEventListener("play", handlePlay);
      video.removeEventListener("volumechange", handleVolumeChange);
      video.removeEventListener("click", handleClick);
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
