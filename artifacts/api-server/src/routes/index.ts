import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import healthRouter from "./health";
import strategiesRouter from "./strategies";
import tradesRouter from "./trades";
import backupRouter from "./backup";
import authRouter from "./auth";

const router: IRouter = Router();

// Auth routes — always public
router.use("/auth", authRouter);
router.use(healthRouter);

// Auth guard — all routes below require a valid session
function requireAuth(req: Request, res: Response, next: NextFunction) {
  const session = req.session as Record<string, unknown>;
  if (session.userId) {
    next();
  } else {
    res.status(401).json({ error: "No autenticado" });
  }
}

router.use(requireAuth);
router.use("/strategies", strategiesRouter);
router.use("/strategies/:id/trades", tradesRouter);
router.use("/backup", backupRouter);

export default router;
