/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ['Orbitron', 'Inter', 'sans-serif'],
        sans: ['Inter', 'Segoe UI', 'sans-serif'],
      },
      colors: {
        bg: "#060709",
        card: "#0f1115",
        border: "#24272d",
        accent: "#4b5563",
        danger: "#ff5d7a",
      },
    },
  },
  plugins: [],
}

