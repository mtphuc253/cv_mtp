import { preload } from "react-dom"
import { HouseLoader } from "@/components/house/house-loader"
import { LIGHTMAP_URLS, MAP_URLS, MODEL_URL } from "@/components/house/office-data"

// The portfolio as a 3D office: walk the mochi around, open the screens (experience, projects, certificates) and
// take the books off the shelf (about me, skills, education, contact).
export const metadata = {
  title: "Phuc's office · 3D portfolio",
  description: "Mai Tan Phuc's portfolio as a 3D office you can walk around.",
  robots: { index: false, follow: false },
}

export default function HousePage() {
  // The room is about 10 MB of model and textures. These hints go out with the HTML, so the browser starts on
  // them at once instead of after the scripts that ask for them have downloaded and run. The model is read with
  // fetch() and the textures with <img crossorigin="anonymous">: the hints use the same mode so they are reused.
  preload(MODEL_URL, { as: "fetch", crossOrigin: "anonymous" })
  for (const url of [...LIGHTMAP_URLS, ...MAP_URLS]) preload(url, { as: "image", crossOrigin: "anonymous" })
  return <HouseLoader />
}
