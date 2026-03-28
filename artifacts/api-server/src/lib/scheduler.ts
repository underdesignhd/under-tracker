import cron from "node-cron";
import archiver from "archiver";
import fs from "fs/promises";
import fsSync from "fs";
import path from "path";
import { db, strategiesTable, tradesTable } from "@workspace/db";
import { logger } from "./logger";

const ESTRATEGIAS_DIR = path.resolve(process.cwd(), "estrategias");
const BACKUPS_DIR = path.resolve(process.cwd(), "backups");

async function runAutoBackup() {
  logger.info("Backup automático semanal iniciado...");

  try {
    await fs.mkdir(BACKUPS_DIR, { recursive: true });

    const strategies = await db.select().from(strategiesTable).orderBy(strategiesTable.createdAt);
    const trades = await db.select().from(tradesTable).orderBy(tradesTable.createdAt);

    const today = new Date().toISOString().slice(0, 10);
    const filename = `undertracker-backup-${today}.zip`;
    const outputPath = path.join(BACKUPS_DIR, filename);

    await new Promise<void>((resolve, reject) => {
      const output = fsSync.createWriteStream(outputPath);
      const archive = archiver("zip", { zlib: { level: 6 } });

      output.on("close", resolve);
      archive.on("error", reject);
      archive.pipe(output);

      const manifest = {
        version: "1.0",
        exportedAt: new Date().toISOString(),
        strategies,
        trades,
      };
      archive.append(JSON.stringify(manifest, null, 2), { name: "manifest.json" });

      for (const section of ["backtesting", "journal"]) {
        const sectionDir = path.join(ESTRATEGIAS_DIR, section);
        try {
          const stratFolders = fsSync.readdirSync(sectionDir);
          for (const stratFolder of stratFolders) {
            const tradesDir = path.join(sectionDir, stratFolder, "trades");
            try {
              const images = fsSync.readdirSync(tradesDir);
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

      archive.finalize();
    });

    // Keep only the last 8 backups (2 months)
    const files = (await fs.readdir(BACKUPS_DIR))
      .filter((f) => f.startsWith("undertracker-backup-") && f.endsWith(".zip"))
      .sort();

    if (files.length > 8) {
      const toDelete = files.slice(0, files.length - 8);
      for (const f of toDelete) {
        await fs.unlink(path.join(BACKUPS_DIR, f));
        logger.info(`Backup antiguo eliminado: ${f}`);
      }
    }

    logger.info(`Backup automático completado: ${filename}`);
  } catch (err) {
    logger.error({ err }, "Error en el backup automático");
  }
}

export function startScheduler() {
  // Every Sunday at 00:00 (cron: minute hour dayOfMonth month dayOfWeek)
  cron.schedule("0 0 * * 0", runAutoBackup, {
    timezone: "Europe/Madrid",
  });

  logger.info("Scheduler iniciado — backup automático cada domingo a las 00:00 (Europe/Madrid)");
}
