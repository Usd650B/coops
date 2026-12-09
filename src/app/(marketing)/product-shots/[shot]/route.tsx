import { ImageResponse } from "next/og";
import { renderShot, SHOT_SIZE, SHOTS, type ShotKey } from "@/components/marketing/product-shots";

// Rendered once at build time into static PNGs (served like any image, optimisable by next/image).
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return SHOTS.map((s) => ({ shot: `${s}.png` }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ shot: string }> }) {
  const { shot } = await params;
  const key = shot.replace(/\.png$/, "") as ShotKey;
  if (!SHOTS.includes(key)) return new Response("Not found", { status: 404 });
  return new ImageResponse(renderShot(key), SHOT_SIZE);
}
