import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        lagoon: { DEFAULT: "#0F4C5C", 700: "#0B3A46", 900: "#072630" },
        zobo: { DEFAULT: "#C2274B", 700: "#9C1D3B" },
        danfo: { DEFAULT: "#F7B500", 600: "#D99C00" },
        paper: "#F2F6F5",
        mist: "#DCE6E4",
        ink: "#0B1F26",
      },
      fontFamily: {
        display: ['"Unbounded Variable"', "ui-sans-serif", "system-ui", "sans-serif"],
        sans: ['"Schibsted Grotesk Variable"', "ui-sans-serif", "system-ui", "sans-serif"],
      },
      borderRadius: { panel: "28px" },
      boxShadow: {
        glass: "0 18px 50px -18px rgba(7,38,48,.45), inset 0 1px 0 rgba(255,255,255,.35)",
      },
    },
  },
  plugins: [],
};

export default config;
