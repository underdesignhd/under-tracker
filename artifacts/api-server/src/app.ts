import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import pg from "pg";
import router from "./routes";
import { logger } from "./lib/logger";
import { startScheduler } from "./lib/scheduler";
import path from "path";
import fs from "fs";

const app: Express = express();

const isProd = process.env.NODE_ENV === "production";
// cookieSecure: true when running behind HTTPS proxy (Replit, Nginx+SSL).
// Set COOKIE_SECURE=false only for plain HTTP Ubuntu installs without SSL.
const inReplit = !!process.env.REPL_ID;
const cookieSecure = process.env.COOKIE_SECURE === "false" ? false : (inReplit || process.env.COOKIE_SECURE === "true");

// Trust reverse proxy (Nginx/Replit) so secure cookies work over HTTPS
if (isProd || inReplit) app.set("trust proxy", 1);

// Auto-create required directories
const ROOT = process.cwd();
for (const dir of ["estrategias", "backups"]) {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) {
    fs.mkdirSync(full, { recursive: true });
    logger.info(`Carpeta creada: ${full}`);
  }
}

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const SESSION_SECRET = process.env.SESSION_SECRET ?? "undertracker-secret-change-in-prod-2025";

// Use PostgreSQL-backed sessions whenever DATABASE_URL is available
// (both dev and prod) so sessions survive server restarts.
let sessionStore: ReturnType<ReturnType<typeof connectPgSimple>> | undefined;
if (process.env.DATABASE_URL) {
  const PgSession = connectPgSimple(session);
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: false });

  // Manually create the sessions table — avoids the table.sql file lookup
  // that fails when running from esbuild bundle.
  pool.query(`
    CREATE TABLE IF NOT EXISTS "session" (
      "sid"    varchar   NOT NULL COLLATE "default",
      "sess"   json      NOT NULL,
      "expire" timestamp(6) NOT NULL,
      CONSTRAINT "session_pkey" PRIMARY KEY ("sid") NOT DEFERRABLE INITIALLY IMMEDIATE
    ) WITH (OIDS=FALSE);
    CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire");
  `).catch((err: unknown) => logger.warn({ err }, "session table init warning"));

  sessionStore = new PgSession({ pool, createTableIfMissing: false }) as ReturnType<ReturnType<typeof connectPgSimple>>;
}

app.use(session({
  store: sessionStore,
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: cookieSecure,
    sameSite: cookieSecure ? "none" : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 días
  },
}));

// Serve uploaded trade images statically
// Path format: /api/uploads/strategies/:strategyName/:filename
const ESTRATEGIAS_DIR = path.resolve(process.cwd(), "estrategias");
app.use("/api/uploads/strategies", express.static(ESTRATEGIAS_DIR, {
  // Allow serving files from subdirectories
  index: false,
}));

app.use("/api", router);

// In production, serve the built frontend static files and handle SPA routing
if (process.env.NODE_ENV === "production") {
  const frontendDist = path.resolve(process.cwd(), "public");
  app.use(express.static(frontendDist));
  app.get(/(.*)/, (_req, res) => {
    res.sendFile(path.join(frontendDist, "index.html"));
  });
}

startScheduler();

export default app;
