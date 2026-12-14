import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { createRoyaltyApiMiddleware } from "./server/royaltyApp.js";

/**
 * Attaches the shared server-side RBAC, Auth, and 8,460-row Metadata API handler
 * to both `vite dev` and `vite preview` servers so backend authorization is enforced
 * consistently regardless of how the prototype is started.
 */
function tkdBackendApiPlugin() {
  const apiMiddleware = createRoyaltyApiMiddleware();
  return {
    name: "tkd-royalty-backend-api",
    configureServer(server) {
      server.middlewares.use(apiMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(apiMiddleware);
    },
  };
}

export default defineConfig({
  plugins: [react(), tkdBackendApiPlugin()],
});
