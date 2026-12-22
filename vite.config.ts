import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    cssTarget: ["chrome110", "safari16"],
    rollupOptions: {
      output: {
        manualChunks(rawId) {
          const id = rawId.replace(/\\/g, "/");
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("react-dom") || id.includes("react-router") || id.includes("/react/") || id.includes("scheduler")) {
            return "vendor-react";
          }
          if (id.includes("motion") || id.includes("framer-motion")) {
            return "vendor-motion";
          }
          if (id.includes("lucide-react")) {
            return "vendor-icons";
          }
          if (id.includes("read-excel-file") || id.includes("fflate")) {
            return "vendor-excel";
          }
          if (id.includes("@capacitor")) {
            return "vendor-capacitor";
          }
          return undefined;
        },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 4173,
    proxy: {
      "/zhixiaoyuan-ai": {
        target: "https://yun.feng.xx.kg",
        changeOrigin: true,
        secure: true,
      },
      "/unix-auth": {
        target: "https://yun.feng.xx.kg",
        changeOrigin: true,
        secure: true,
        configure(proxy) {
          // The local preview is served over HTTP, so browsers would reject the
          // production Secure cookie. HTTPS production responses are unchanged.
          const proxyServer = proxy as unknown as {
            on: (event: "proxyRes", listener: (response: { headers: Record<string, unknown> }) => void) => void;
          };
          proxyServer.on("proxyRes", (proxyResponse) => {
            const cookies = proxyResponse.headers["set-cookie"];
            if (Array.isArray(cookies)) {
              proxyResponse.headers["set-cookie"] = cookies.map((cookie) =>
                String(cookie).replace(/;\s*Secure/gi, ""),
              );
            } else if (typeof cookies === "string") {
              proxyResponse.headers["set-cookie"] = cookies.replace(/;\s*Secure/gi, "");
            }
          });
        },
      },
    },
  },
});
