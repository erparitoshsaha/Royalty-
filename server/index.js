import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRoyaltyApiMiddleware } from "./royaltyApp.js";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
};

export function createStandaloneServer(options = {}) {
  const apiHandler = createRoyaltyApiMiddleware(options);
  const distDir = path.resolve(process.cwd(), "dist");
  const publicDir = path.resolve(process.cwd(), "public");

  return http.createServer(async (req, res) => {
    const handled = await apiHandler(req, res, null);
    if (handled !== false || res.writableEnded) return;

    const reqPath = new URL(req.url || "/", "http://localhost").pathname;
    const relPath = reqPath === "/" ? "index.html" : reqPath.replace(/^\/+/, "");

    for (const rootDir of [distDir, publicDir]) {
      const candidate = path.resolve(rootDir, relPath);
      if (candidate.startsWith(rootDir) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        const ext = path.extname(candidate).toLowerCase();
        res.statusCode = 200;
        res.setHeader("Content-Type", MIME_TYPES[ext] || "application/octet-stream");
        fs.createReadStream(candidate).pipe(res);
        return;
      }
    }

    const fallbackIndex = path.join(distDir, "index.html");
    if (fs.existsSync(fallbackIndex)) {
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      fs.createReadStream(fallbackIndex).pipe(res);
      return;
    }

    res.statusCode = 404;
    res.end("Not found. Build frontend with `npm run build` first.");
  });
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("server\\index.js") || process.argv[1]?.endsWith("server/index.js")) {
  const port = Number(process.env.PORT || 3001);
  const server = createStandaloneServer();
  server.listen(port, "127.0.0.1", () => {
    console.log(`TKD Royalty RBAC Server running at http://127.0.0.1:${port}`);
  });
}
