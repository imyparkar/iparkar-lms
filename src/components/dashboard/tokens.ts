import type { Band, Classification } from "@/lib/analytics/dashboard";

/**
 * One semantic palette for every dashboard chart and indicator, drawn from the
 * iParkar tokens: green = strong/completed, blue = in progress, amber =
 * improvement required, red = low performance, grey = neutral / no data.
 * Colour is never the only signal: every mark also carries a label and value.
 */
export const BAND_FILL: Record<Band, string> = {
  strong: "#2f8f4e",     // green
  good: "#8a9a5b",       // moss-green (lighter green family)
  developing: "#e89d01", // saffron (amber)
  needs: "#e32d14",      // vermillion (red)
};
export const NEUTRAL_FILL = "#d6d3d1";
export const ACTION_BLUE = "#0075de";

export const CLASS_PILL: Record<Classification, string> = {
  strong: "bg-[#dff3e4] text-[#14532d]",
  good: "bg-[#eef1e4] text-[#3f4a1c]",
  developing: "bg-[#fff1cc] text-[#6b4700]",
  needs: "bg-[#fde3df] text-[#8a1a0b]",
  insufficient: "bg-paper text-graphite border border-hairline",
  "no-data": "bg-paper text-graphite border border-hairline",
};
