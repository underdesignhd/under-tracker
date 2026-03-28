import { Router, type Request, type Response } from "express";
import { db, strategiesTable, tradesTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import multer from "multer";
import fs from "fs/promises";
import path from "path";

type StrategyParams = { id: string };
type TradeParams = { id: string; tradeId: string };

const router = Router({ mergeParams: true });

// Parse trade result from filename
// e.g. "MES JUN26 (500 Volume) 2025_07_01 (20_42_20) SL" => SL
// e.g. "MES JUN26 (500 Volume) 2025_07_01 (20_42_20) TP" => TP
// If neither found, default to TP (profit)
function parseTradeFilename(filename: string): {
  instrument: string;
  tradeDate: string;
  tradeTime: string;
  result: "TP" | "SL";
} {
  // Remove extension
  const base = path.basename(filename, path.extname(filename));

  // Try to extract result (SL or TP at end)
  let result: "TP" | "SL" = "TP";
  if (/\bSL\b/i.test(base)) {
    result = "SL";
  } else if (/\bTP\b/i.test(base)) {
    result = "TP";
  }

  // Try to extract date: pattern YYYY_MM_DD
  const dateMatch = base.match(/(\d{4})_(\d{2})_(\d{2})/);
  let tradeDate = "";
  if (dateMatch) {
    const [, year, month, day] = dateMatch;
    tradeDate = `${day}/${month}/${year}`;
  }

  // Try to extract time: pattern (HH_MM_SS)
  const timeMatch = base.match(/\((\d{2})_(\d{2})_(\d{2})\)/);
  let tradeTime = "";
  if (timeMatch) {
    const [, hh, mm, ss] = timeMatch;
    tradeTime = `${hh}:${mm}:${ss}`;
  }

  // Extract instrument: everything before the date pattern
  let instrument = base;
  if (dateMatch) {
    instrument = base.substring(0, base.indexOf(dateMatch[0])).trim();
    // Clean trailing spaces/punctuation
    instrument = instrument.replace(/[\s_\-]+$/, "").trim();
  }

  return { instrument, tradeDate, tradeTime, result };
}

// Convert DD/MM/YYYY + HH:MM:SS to a numeric timestamp for sorting
function toSortKey(tradeDate: string, tradeTime: string): number {
  // tradeDate: "DD/MM/YYYY", tradeTime: "HH:MM:SS"
  const [day, month, year] = tradeDate.split("/");
  const [hh = "00", mm = "00", ss = "00"] = (tradeTime || "").split(":");
  if (!day || !month || !year) return 0;
  return new Date(`${year}-${month}-${day}T${hh}:${mm}:${ss}`).getTime();
}

function buildImageUrl(section: string, strategyName: string, filename: string): string {
  const safeName = strategyName.replace(/[^a-zA-Z0-9_\-\s]/g, "_").trim();
  return `/api/uploads/strategies/${encodeURIComponent(section)}/${encodeURIComponent(safeName)}/trades/${encodeURIComponent(filename)}`;
}

// GET /api/strategies/:id/trades
router.get("/", async (req: Request<StrategyParams>, res: Response) => {
  const strategyId = parseInt(req.params.id);
  if (isNaN(strategyId)) {
    res.status(400).json({ error: "Invalid strategy ID" });
    return;
  }

  const [strategy] = await db.select().from(strategiesTable).where(eq(strategiesTable.id, strategyId));
  if (!strategy) {
    res.status(404).json({ error: "Strategy not found" });
    return;
  }

  const trades = await db
    .select()
    .from(tradesTable)
    .where(eq(tradesTable.strategyId, strategyId));

  // Sort by trade date + time (oldest first), fallback to createdAt
  trades.sort((a, b) => {
    const ka = toSortKey(a.tradeDate, a.tradeTime);
    const kb = toSortKey(b.tradeDate, b.tradeTime);
    if (ka !== kb) return ka - kb;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });

  const result = trades.map((t) => ({
    ...t,
    imageUrl: buildImageUrl(strategy.section, strategy.name, t.imageFilename),
  }));

  res.json(result);
});

// POST /api/strategies/:id/trades/upload
router.post("/upload", async (req: Request<StrategyParams>, res: Response) => {
  const strategyId = parseInt(req.params.id);
  if (isNaN(strategyId)) {
    res.status(400).json({ error: "Invalid strategy ID" });
    return;
  }

  const [strategy] = await db.select().from(strategiesTable).where(eq(strategiesTable.id, strategyId));
  if (!strategy) {
    res.status(404).json({ error: "Strategy not found" });
    return;
  }

  const tradesDir = path.join(strategy.folderPath, "trades");
  await fs.mkdir(tradesDir, { recursive: true });

  // Configure multer with disk storage
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, tradesDir),
    filename: (_req, file, cb) => cb(null, file.originalname),
  });

  const upload = multer({
    storage,
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if ([".png", ".jpg", ".jpeg"].includes(ext)) {
        cb(null, true);
      } else {
        cb(new Error("Only PNG/JPG images are allowed"));
      }
    },
  }).array("files");

  upload(req, res, async (err) => {
    if (err) {
      res.status(400).json({ error: err.message });
      return;
    }

    const files = (req.files as Express.Multer.File[]) || [];
    const insertedTrades = [];

    for (const file of files) {
      const { instrument, tradeDate, tradeTime, result } = parseTradeFilename(file.originalname);

      // Check if already in DB (by filename + strategyId)
      const existing = await db
        .select()
        .from(tradesTable)
        .where(and(eq(tradesTable.strategyId, strategyId), eq(tradesTable.imageFilename, file.originalname)));

      if (existing.length > 0) {
        insertedTrades.push({
          ...existing[0],
          imageUrl: buildImageUrl(strategy.section, strategy.name, file.originalname),
        });
        continue;
      }

      const [trade] = await db
        .insert(tradesTable)
        .values({ strategyId, instrument, tradeDate, tradeTime, result, imageFilename: file.originalname })
        .returning();

      insertedTrades.push({
        ...trade,
        imageUrl: buildImageUrl(strategy.section, strategy.name, file.originalname),
      });
    }

    res.status(201).json(insertedTrades);
  });
});

// POST /api/strategies/:id/trades/reload
router.post("/reload", async (req: Request<StrategyParams>, res: Response) => {
  const strategyId = parseInt(req.params.id);
  if (isNaN(strategyId)) {
    res.status(400).json({ error: "Invalid strategy ID" });
    return;
  }

  const [strategy] = await db.select().from(strategiesTable).where(eq(strategiesTable.id, strategyId));
  if (!strategy) {
    res.status(404).json({ error: "Strategy not found" });
    return;
  }

  const tradesDir = path.join(strategy.folderPath, "trades");

  let files: string[] = [];
  try {
    const entries = await fs.readdir(tradesDir);
    files = entries.filter((f) => /\.(png|jpg|jpeg)$/i.test(f));
  } catch {
    // Folder may not exist yet
  }

  const insertedTrades = [];

  for (const filename of files) {
    const existing = await db
      .select()
      .from(tradesTable)
      .where(and(eq(tradesTable.strategyId, strategyId), eq(tradesTable.imageFilename, filename)));

    if (existing.length > 0) {
      insertedTrades.push({
        ...existing[0],
        imageUrl: buildImageUrl(strategy.section, strategy.name, filename),
      });
      continue;
    }

    const { instrument, tradeDate, tradeTime, result } = parseTradeFilename(filename);

    const [trade] = await db
      .insert(tradesTable)
      .values({ strategyId, instrument, tradeDate, tradeTime, result, imageFilename: filename })
      .returning();

    insertedTrades.push({
      ...trade,
      imageUrl: buildImageUrl(strategy.section, strategy.name, filename),
    });
  }

  res.json(insertedTrades);
});

// PATCH /api/strategies/:strategyId/trades/:tradeId
router.patch("/:tradeId", async (req: Request<TradeParams>, res: Response) => {
  const strategyId = parseInt(req.params.id);
  const tradeId = parseInt(req.params.tradeId);

  if (isNaN(strategyId) || isNaN(tradeId)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const { result, notes } = req.body;

  if (result !== undefined && result !== "TP" && result !== "SL") {
    res.status(400).json({ error: "Result must be TP or SL" });
    return;
  }

  const updateData: Record<string, unknown> = {};
  if (result !== undefined) updateData.result = result;
  if (notes !== undefined) updateData.notes = notes === "" ? null : notes;

  if (Object.keys(updateData).length === 0) {
    res.status(400).json({ error: "Nothing to update" });
    return;
  }

  const [strategy] = await db.select().from(strategiesTable).where(eq(strategiesTable.id, strategyId));
  if (!strategy) {
    res.status(404).json({ error: "Strategy not found" });
    return;
  }

  const [trade] = await db
    .update(tradesTable)
    .set(updateData)
    .where(and(eq(tradesTable.id, tradeId), eq(tradesTable.strategyId, strategyId)))
    .returning();

  if (!trade) {
    res.status(404).json({ error: "Trade not found" });
    return;
  }

  res.json({ ...trade, imageUrl: buildImageUrl(strategy.section, strategy.name, trade.imageFilename) });
});

// DELETE /api/strategies/:strategyId/trades/:tradeId
router.delete("/:tradeId", async (req: Request<TradeParams>, res: Response) => {
  const strategyId = parseInt(req.params.id);
  const tradeId = parseInt(req.params.tradeId);

  if (isNaN(strategyId) || isNaN(tradeId)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const [strategy] = await db.select().from(strategiesTable).where(eq(strategiesTable.id, strategyId));
  if (!strategy) {
    res.status(404).json({ error: "Strategy not found" });
    return;
  }

  const [trade] = await db
    .select()
    .from(tradesTable)
    .where(and(eq(tradesTable.id, tradeId), eq(tradesTable.strategyId, strategyId)));

  if (!trade) {
    res.status(404).json({ error: "Trade not found" });
    return;
  }

  // Delete the image file
  const imagePath = path.join(strategy.folderPath, "trades", trade.imageFilename);
  try {
    await fs.unlink(imagePath);
  } catch {
    // File may not exist, continue
  }

  await db.delete(tradesTable).where(eq(tradesTable.id, tradeId));

  res.json({ message: "Trade deleted" });
});

export default router;
