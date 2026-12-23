import { preload } from "react-dom"
import { HouseLoader } from "@/components/house/house-loader"
import { LIGHTMAP_URLS, MAP_URLS, MODEL_URL } from "@/components/house/office-data"

// The Business Analyst edition of the 3D office (the Full-Stack one lives at /house): the same room and the same
// mochi, with the screens, books and TV telling the analyst's CV. Content: src/data/ba/.
export const metadata = {
  title: "Phuc's office · 3D portfolio (Business Analyst)",
  description: "Mai Tan Phuc's Business Analyst portfolio as a 3D office you can walk around.",
  robots: { index: false, follow: false },
}

export default function BusinessAnalystHousePage() {
  // The same room as /house, so the same hints: they go out with the HTML and the browser starts on the model and
  // textures at once (see app/house/page.js).
  preload(MODEL_URL, { as: "fetch", crossOrigin: "anonymous" })
  for (const url of [...LIGHTMAP_URLS, ...MAP_URLS]) preload(url, { as: "image", crossOrigin: "anonymous" })
  return <HouseLoader edition="ba" />
}
