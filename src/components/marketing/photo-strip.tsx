import Image from "next/image";
import type { UgcPhoto } from "@/lib/marketing/data";

/** Real, consented photos only (from ugc_assets). Rendered with next/image + blur placeholders. */
export function PhotoStrip({ photos }: { photos: UgcPhoto[] }) {
  return (
    <ul className="-mx-5 flex snap-x gap-4 overflow-x-auto px-5 pb-4 sm:mx-0 sm:px-0">
      {photos.map((p, i) => (
        <li key={p.id} className="shrink-0 snap-start">
          <figure className="relative h-64 overflow-hidden rounded-2xl sm:h-80" style={{ aspectRatio: `${p.width} / ${p.height}` }}>
            <Image
              src={p.src}
              alt={p.alt}
              fill
              sizes="(max-width: 640px) 80vw, 480px"
              className="object-cover"
              placeholder={p.blurDataURL ? "blur" : "empty"}
              blurDataURL={p.blurDataURL ?? undefined}
              loading={i < 2 ? "eager" : "lazy"}
            />
            {(p.personName || p.company) && (
              <figcaption className="absolute bottom-3 left-3 rounded-md bg-black/55 px-2 py-1 text-xs text-white backdrop-blur">
                {[p.personName, p.company].filter(Boolean).join(" · ")}
              </figcaption>
            )}
          </figure>
        </li>
      ))}
    </ul>
  );
}
