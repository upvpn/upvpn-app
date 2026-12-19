/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      // every color is a token of src/index.css, which has a light and a dark
      // value: components never name a raw color
      colors: {
        window: "var(--window)",
        sidebar: "var(--sidebar)",
        sheet: "var(--sheet)",
        card: "var(--card)",
        // fill of a card or a group of rows, for the surface it is on
        group: "var(--group)",
        "group-selected": "var(--group-selected)",
        field: "var(--field)",
        hover: "var(--hover)",
        pressed: "var(--pressed)",
        line: "var(--line)",
        track: "var(--track)",
        fg: {
          DEFAULT: "var(--text)",
          2: "var(--text-2)",
          3: "var(--text-3)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          hover: "var(--accent-hover)",
          soft: "var(--accent-soft)",
        },
        warm: "var(--warm)",
        cold: "var(--cold)",
        ok: "var(--ok)",
        danger: "var(--danger)",
        warn: "var(--warn)",
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        mono: ["var(--font-mono)"],
      },
      // whole pixels, for sizes and for line heights: text stays on the pixel grid
      fontSize: {
        "2xs": ["11px", "14px"],
        xs: ["12px", "16px"],
        sm: ["13px", "18px"],
        base: ["14px", "20px"],
        md: ["15px", "20px"],
        lg: ["17px", "22px"],
        xl: ["20px", "26px"],
        "2xl": ["28px", "34px"],
      },
      borderRadius: {
        row: "8px",
        group: "10px",
        card: "14px",
        sheet: "14px",
      },
      boxShadow: {
        sheet: "var(--shadow-sheet)",
        pane: "var(--shadow-pane)",
        knob: "0 1px 3px rgba(0, 0, 0, 0.25), 0 0 0 0.5px rgba(0, 0, 0, 0.06)",
      },
    },
  },
  plugins: [],
};
