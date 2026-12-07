"use client";

import Image from "next/image";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useImageSlideshow } from "@/hooks/use-image-slideshow";
import { productImageUrl } from "@/lib/data";

export function ProductImageGallery({
  image,
  images,
  name,
}: {
  image: string;
  images?: string[];
  name: string;
}) {
  const slides = [...new Set([...(images ?? []), image].filter(Boolean))];
  const { activeIndex, setActiveIndex, isPlaying, setIsPlaying } =
    useImageSlideshow(slides.length);
  const activeImage = slides[activeIndex] ?? image;

  if (!activeImage) return null;

  const showImage = (index: number) =>
    setActiveIndex((index + slides.length) % slides.length);

  return (
    <div>
      <div className="relative overflow-hidden rounded-[20px] bg-white sm:rounded-[30px]">
        <Image
          src={productImageUrl(activeImage)}
          alt={`${name} - image ${activeIndex + 1}`}
          width={1200}
          height={900}
          priority
          sizes="(max-width: 1024px) 100vw, 55vw"
          className="aspect-[4/3] w-full object-cover"
        />
        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => setIsPlaying((playing) => !playing)}
              aria-label={isPlaying ? "Pause product image slideshow" : "Play product image slideshow"}
              aria-pressed={!isPlaying}
              className="absolute bottom-3 left-3 grid h-10 w-10 place-items-center rounded-full bg-white/90 text-ink shadow hover:bg-white"
            >
              {isPlaying ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => showImage(activeIndex - 1)}
              aria-label="Show previous product image"
              className="absolute left-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink shadow hover:bg-white"
            >
              <ChevronLeft size={22} />
            </button>
            <button
              type="button"
              onClick={() => showImage(activeIndex + 1)}
              aria-label="Show next product image"
              className="absolute right-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink shadow hover:bg-white"
            >
              <ChevronRight size={22} />
            </button>
            <span
              aria-live="polite"
              className="absolute bottom-3 right-3 rounded-full bg-ink/75 px-3 py-1 text-xs font-semibold text-white"
            >
              {activeIndex + 1} / {slides.length}
            </span>
          </>
        )}
      </div>
      {slides.length > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto">
          {slides.map((slide, index) => (
            <button
              key={slide}
              type="button"
              onClick={() => showImage(index)}
              aria-label={`Show product image ${index + 1}`}
              aria-current={activeIndex === index}
              className={`shrink-0 overflow-hidden rounded-xl border-2 ${
                activeIndex === index
                  ? "border-lagoon"
                  : "border-transparent opacity-70 hover:opacity-100"
              }`}
            >
              <Image
                src={productImageUrl(slide)}
                alt=""
                width={80}
                height={80}
                sizes="80px"
                className="h-16 w-16 object-cover sm:h-20 sm:w-20"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
