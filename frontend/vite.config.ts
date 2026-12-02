import { defineConfig, loadEnv } from "vite";
export default defineConfig(({ mode }) => ({
  optimizeDeps: { include: ["wellknown", "rbush", "polylabel"] },
  server: {
    proxy: {
      "/api": loadEnv(mode, ".", "").API_ORIGIN || "http://127.0.0.1:8080",
    },
  },
}));
