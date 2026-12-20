import { Router, type IRouter } from "express";
import healthRouter from "./health";
import documentsRouter from "./documents";
import qaRouter from "./qa";

const router: IRouter = Router();

router.use(healthRouter);
router.use(documentsRouter);
router.use(qaRouter);

export default router;
