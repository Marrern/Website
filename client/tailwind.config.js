/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        suqteal: '#0F4C45',
        suqemerald: '#177766',
        suqgold: '#D2A64A',
        warmwhite: '#FAF9F6',
        maltablue: '#0F4C45',
        maltagold: '#D2A64A',
        maltared: '#CC0000',
      },
      fontFamily: {
        sans: ['Aptos', 'Segoe UI', 'Helvetica Neue', 'sans-serif'],
        display: ['Aptos Display', 'Aptos', 'Segoe UI', 'sans-serif'],
      },
    },
  },
  plugins: [],
}