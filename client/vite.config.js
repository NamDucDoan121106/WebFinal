import { memberBPwa } from "./member-b-pwa.js";
import process from "node:process";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
    plugins: [react(), memberBPwa()],

    server: {
        port: 5173,
        strictPort: true,

        proxy: {
            "/api": {
                target: process.env.API_PROXY_TARGET
                    || "http://127.0.0.1:3000",

                changeOrigin: true
            },

            "/socket.io": {
                target: process.env.API_PROXY_TARGET
                    || "http://127.0.0.1:3000",

                ws: true,
                changeOrigin: true
            }
        }
    }
});