import { Router, type IRouter } from "express";
import { db, strategiesTable, tradesTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import fs from "fs/promises";
import path from "path";

const router: IRouter = Router();

// Base directory for strategy data
const DATA_DIR = path.resolve(process.cwd(), "estrategias");

async function ensureDir(dirPath: string) {
  await fs.mkdir(dirPath, { recursive: true });
}

function getStrategyFolder(name: string, section: string): string {
  // Sanitize the name for filesystem use, prefix with section to avoid collisions
  const safe = name.replace(/[^a-zA-Z0-9_\-\s]/g, "_").trim();
  return path.join(DATA_DIR, section, safe);
}

async function calcStrategyStats(strategyId: number) {
  const trades = await db
    .select()
    .from(tradesTable)
    .where(eq(tradesTable.strategyId, strategyId));

  const total = trades.length;
  const totalTp = trades.filter((t) => t.result === "TP").length;
  const totalSl = trades.filter((t) => t.result === "SL").length;
  const winRate = total > 0 ? Math.round((totalTp / total) * 100) : 0;

  return { totalTrades: total, totalTp, totalSl, winRate };
}

// GET /api/strategies?section=backtesting|journal
router.get("/", async (req, res) => {
  const section = req.query.section as string;
  if (section !== "backtesting" && section !== "journal") {
    res.status(400).json({ error: "section query param must be 'backtesting' or 'journal'" });
    return;
  }

  const strategies = await db
    .select()
    .from(strategiesTable)
    .where(eq(strategiesTable.section, section))
    .orderBy(strategiesTable.createdAt);

  const result = await Promise.all(
    strategies.map(async (s) => {
      const stats = await calcStrategyStats(s.id);
      return { ...s, ...stats };
    })
  );

  res.json(result);
});

// POST /api/strategies
router.post("/", async (req, res) => {
  const { name, description, section } = req.body;

  if (!name || typeof name !== "string" || name.trim() === "") {
    res.status(400).json({ error: "Name is required" });
    return;
  }

  if (section !== "backtesting" && section !== "journal") {
    res.status(400).json({ error: "section must be 'backtesting' or 'journal'" });
    return;
  }

  const folderPath = getStrategyFolder(name.trim(), section);
  const tradesPath = path.join(folderPath, "trades");

  // Create the folder structure
  await ensureDir(tradesPath);

  const [strategy] = await db
    .insert(strategiesTable)
    .values({
      name: name.trim(),
      description: description || null,
      section,
      folderPath,
    })
    .returning();

  res.status(201).json({ ...strategy, totalTrades: 0, totalTp: 0, totalSl: 0, winRate: 0 });
});

// GET /api/strategies/:id
router.get("/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const [strategy] = await db.select().from(strategiesTable).where(eq(strategiesTable.id, id));
  if (!strategy) {
    res.status(404).json({ error: "Strategy not found" });
    return;
  }

  const stats = await calcStrategyStats(id);
  res.json({ ...strategy, ...stats });
});

// DELETE /api/strategies/:id
router.delete("/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const [strategy] = await db.select().from(strategiesTable).where(eq(strategiesTable.id, id));
  if (!strategy) {
    res.status(404).json({ error: "Strategy not found" });
    return;
  }

  // Delete strategy folder
  try {
    await fs.rm(strategy.folderPath, { recursive: true, force: true });
  } catch {
    // Folder may not exist, continue
  }

  // Delete from DB (trades cascade)
  await db.delete(strategiesTable).where(eq(strategiesTable.id, id));

  res.json({ message: "Strategy deleted" });
});

export default router;
