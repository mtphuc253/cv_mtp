// The colours of the stage: each part of the CV is one deep colour, white text and a pale shade of the same hue.
export const THEMES = {
  home: { bg: "#2742d6", fg: "#ffffff", accent: "#ffd84a" },
  about: { bg: "#b53b23", fg: "#ffffff", accent: "#ffd9a8" },
  experience: { bg: "#14654c", fg: "#ffffff", accent: "#c6f57a" },
  projects: { bg: "#512a86", fg: "#ffffff", accent: "#ffb3ec" },
  skills: { bg: "#0c5380", fg: "#ffffff", accent: "#8ee7ff" },
  education: { bg: "#97480f", fg: "#ffffff", accent: "#ffe08a" },
  certificates: { bg: "#821d4b", fg: "#ffffff", accent: "#ffc2d4" },
  contact: { bg: "#141414", fg: "#ffffff", accent: "#ffd84a" },
}

export const themeOf = (topic) => THEMES[topic] ?? THEMES.home
