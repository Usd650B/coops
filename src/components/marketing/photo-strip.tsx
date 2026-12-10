import Image from "next/image";
import type { UgcPhoto } from "@/lib/marketing/data";

/** Real, consented photos only (from ugc_assets). Rendered with next/image + blur placeholders. */
export function PhotoStrip({ photos }: { photos: UgcPhoto[] }) {
  return (
    <ul className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-4 sm:mx-0 sm:px-0">
      {photos.map((p, i) => (
        <li key={p.id} className="shrink-0 snap-start">
          <figure
            className="group bg-muted relative h-64 overflow-hidden rounded-2xl border border-black/10 shadow-[0_20px_50px_-30px_rgba(11,15,26,.35)] dark:border-white/10 sm:h-[290px] 2xl:h-80"
            style={{ aspectRatio: `${p.width} / ${p.height}` }}
          >
            <Image
              src={p.src}
              alt={p.alt}
              fill
              sizes="(max-width: 640px) 80vw, 480px"
              className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
              placeholder={p.blurDataURL ? "blur" : "empty"}
              blurDataURL={p.blurDataURL ?? undefined}
              loading={i < 4 ? "eager" : "lazy"}
            />
            {(p.personName || p.company) && (
              <figcaption className="absolute bottom-3 left-3 max-w-[calc(100%-1.5rem)] truncate rounded-full border border-white/15 bg-black/60 px-3 py-1 text-xs font-medium text-white backdrop-blur-md">
                {[p.personName, p.company].filter(Boolean).join(" · ")}
              </figcaption>
            )}
          </figure>
        </li>
      ))}
    </ul>
  );
}
