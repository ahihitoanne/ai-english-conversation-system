import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/features/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/sections/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--surface)", foreground: "var(--text)", border: "var(--border)",
        "muted-foreground": "var(--text-muted)", secondary: "var(--surface-muted)",
        primary: "#6d42dc", "primary-foreground": "#fff", card: "#18132b",
      },
    },
  },
  plugins: [],
};

export default config;

