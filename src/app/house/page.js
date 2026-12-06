import { HouseLoader } from "@/components/house/house-loader"

// The portfolio as a 3D office: walk the mochi around, open the screens (experience, projects, certificates) and
// take the books off the shelf (about me, skills, education, contact).
export const metadata = {
  title: "Phuc's office · 3D portfolio",
  description: "Mai Tan Phuc's portfolio as a 3D office you can walk around.",
  robots: { index: false, follow: false },
}

export default function HousePage() {
  return <HouseLoader />
}
