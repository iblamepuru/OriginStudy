import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const proxy = { "/api": "http://localhost:8000", "/health": "http://localhost:8000" };

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
});
