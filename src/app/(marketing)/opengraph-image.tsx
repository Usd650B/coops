import { renderOgImage, ogSize } from "@/components/marketing/og-image";

export const alt = "Coops — AI quality assurance for contact centers";
export const size = ogSize;
export const contentType = "image/png";

export default function Image() {
  return renderOgImage("en");
}
