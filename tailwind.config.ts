import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        emeraldBrand: "var(--accent-emerald)",
        emeraldDeep: "var(--accent-emerald-deep)",
        goldBrand: "var(--accent-gold)",
        skyGlow: "var(--accent-sky)",
        glassText: "var(--text-primary)",
        glassMuted: "var(--text-secondary)",
      },
      borderRadius: {
        glass: "24px",
        pill: "9999px",
      },
      transitionDuration: {
        glass: "250ms",
      },
      boxShadow: {
        glass: "var(--glass-shadow)",
        "glass-button": "var(--button-primary-shadow)",
      },
    },
  },
  plugins: [],
};

export default config;
