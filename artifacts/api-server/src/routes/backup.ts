import { Router, type Request, type Response } from "express";
import { db, strategiesTable, tradesTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import archiver from "archiver";
import unzipper from "unzipper";
import multer from "multer";
import fs from "fs/promises";
import fsSync from "fs";
import path from "path";

const router = Router();

const ESTRATEGIAS_DIR = path.resolve(process.cwd(), "estrategias");
const BACKUPS_DIR = path.resolve(process.cwd(), "backups");

// ─── LIST AUTO BACKUPS ────────────────────────────────────────────────────────
// GET /api/backup/list
router.get("/list", async (_req: Request, res: Response) => {
  try {
    await fs.mkdir(BACKUPS_DIR, { recursive: true });
    const files = (await fs.readdir(BACKUPS_DIR))
      .filter((f) => f.startsWith("undertracker-backup-") && f.endsWith(".zip"))
      .sort()
      .reverse();

    const result = await Promise.all(
      files.map(async (f) => {
        const stat = await fs.stat(path.join(BACKUPS_DIR, f));
        return { filename: f, size: stat.size, createdAt: stat.mtime.toISOString() };
      })
    );
    res.json(result);
  } catch {
    res.json([]);
  }
});

// ─── DOWNLOAD AUTO BACKUP ─────────────────────────────────────────────────────
// GET /api/backup/download/:filename
router.get("/download/:filename", async (req: Request, res: Response) => {
  const { filename } = req.params;
  if (!filename.startsWith("undertracker-backup-") || !filename.endsWith(".zip")) {
    res.status(400).json({ error: "Nombre de archivo inválido" });
    return;
  }
  const filePath = path.join(BACKUPS_DIR, filename);
  if (!fsSync.existsSync(filePath)) {
    res.status(404).json({ error: "Backup no encontrado" });
    return;
  }
  res.download(filePath, filename);
});

// ─── EXPORT ──────────────────────────────────────────────────────────────────
// GET /api/backup/export
router.get("/export", async (_req: Request, res: Response) => {
  const strategies = await db.select().from(strategiesTable).orderBy(strategiesTable.createdAt);
  const trades = await db.select().from(tradesTable).orderBy(tradesTable.createdAt);

  const today = new Date().toISOString().slice(0, 10);
  const filename = `undertracker-backup-${today}.zip`;

  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);

  const archive = archiver("zip", { zlib: { level: 6 } });
  archive.pipe(res);

  // Write manifest with all DB data
  const manifest = {
    version: "1.0",
    exportedAt: new Date().toISOString(),
    strategies,
    trades,
  };
  archive.append(JSON.stringify(manifest, null, 2), { name: "manifest.json" });

  // Append all image files from estrategias/ folder
  for (const section of ["backtesting", "journal"]) {
    const sectionDir = path.join(ESTRATEGIAS_DIR, section);
    try {
      const stratFolders = await fs.readdir(sectionDir);
      for (const stratFolder of stratFolders) {
        const tradesDir = path.join(sectionDir, stratFolder, "trades");
        try {
          const images = await fs.readdir(tradesDir);
          for (const img of images) {
            if (/\.(png|jpg|jpeg)$/i.test(img)) {
              const fullPath = path.join(tradesDir, img);
              archive.file(fullPath, {
                name: `images/${section}/${stratFolder}/trades/${img}`,
              });
            }
          }
        } catch {
          // trades folder may not exist
        }
      }
    } catch {
      // section folder may not exist
    }
  }

  await archive.finalize();
});

// ─── IMPORT ──────────────────────────────────────────────────────────────────
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 500 * 1024 * 1024 } });

// POST /api/backup/import
router.post("/import", upload.single("backup"), async (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: "No se recibió ningún archivo ZIP" });
    return;
  }

  try {
    // Parse ZIP from buffer
    const directory = await unzipper.Open.buffer(req.file.buffer);

    // Find and parse manifest
    const manifestEntry = directory.files.find((f) => f.path === "manifest.json");
    if (!manifestEntry) {
      res.status(400).json({ error: "Archivo inválido: falta manifest.json" });
      return;
    }

    const manifestBuf = await manifestEntry.buffer();
    const manifest = JSON.parse(manifestBuf.toString("utf-8")) as {
      version: string;
      strategies: Array<{ id: number; name: string; description: string | null; section: string; folderPath: string; createdAt: string }>;
      trades: Array<{ id: number; strategyId: number; instrument: string; tradeDate: string; tradeTime: string; result: string; imageFilename: string; createdAt: string }>;
    };

    if (!manifest.strategies || !manifest.trades) {
      res.status(400).json({ error: "Formato de backup inválido" });
      return;
    }

    // Build old-id → new-id mapping for strategies
    const strategyIdMap = new Map<number, number>();
    let importedStrategies = 0;
    let importedTrades = 0;

    for (const s of manifest.strategies) {
      const section = s.section || "backtesting";
      const safeName = s.name.replace(/[^a-zA-Z0-9_\-\s]/g, "_").trim();
      const folderPath = path.join(ESTRATEGIAS_DIR, section, safeName);
      await fs.mkdir(path.join(folderPath, "trades"), { recursive: true });

      // Check if strategy with same name+section already exists
      const existing = await db
        .select()
        .from(strategiesTable)
        .where(and(eq(strategiesTable.name, s.name), eq(strategiesTable.section, section)));

      let newId: number;
      if (existing.length > 0) {
        newId = existing[0].id;
      } else {
        const [inserted] = await db
          .insert(strategiesTable)
          .values({ name: s.name, description: s.description, section, folderPath })
          .returning();
        newId = inserted.id;
        importedStrategies++;
      }
      strategyIdMap.set(s.id, newId);
    }

    // Extract images from ZIP
    for (const entry of directory.files) {
      if (!entry.path.startsWith("images/") || entry.type === "Directory") continue;
      if (!/\.(png|jpg|jpeg)$/i.test(entry.path)) continue;

      const relativePath = entry.path.replace(/^images\//, "");
      const destPath = path.join(ESTRATEGIAS_DIR, relativePath);
      await fs.mkdir(path.dirname(destPath), { recursive: true });
      const buf = await entry.buffer();
      await fs.writeFile(destPath, buf);
    }

    // Import trades
    for (const t of manifest.trades) {
      const newStrategyId = strategyIdMap.get(t.strategyId);
      if (!newStrategyId) continue;

      const existing = await db
        .select()
        .from(tradesTable)
        .where(and(eq(tradesTable.strategyId, newStrategyId), eq(tradesTable.imageFilename, t.imageFilename)));

      if (existing.length === 0) {
        await db.insert(tradesTable).values({
          strategyId: newStrategyId,
          instrument: t.instrument,
          tradeDate: t.tradeDate,
          tradeTime: t.tradeTime,
          result: t.result as "TP" | "SL",
          imageFilename: t.imageFilename,
        });
        importedTrades++;
      }
    }

    res.json({
      ok: true,
      importedStrategies,
      importedTrades,
      totalStrategies: manifest.strategies.length,
      totalTrades: manifest.trades.length,
    });
  } catch (err) {
    console.error("Import error:", err);
    res.status(500).json({ error: "Error al procesar el backup" });
  }
});

export default router;
