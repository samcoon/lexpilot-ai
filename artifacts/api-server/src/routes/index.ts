import { Router, type IRouter } from "express";
import healthRouter from "./health";
import documentsRouter from "./documents";
import qaRouter from "./qa";
import reviewsRouter from "./reviews";

const router: IRouter = Router();

router.use(healthRouter);
router.use(documentsRouter);
router.use(qaRouter);
router.use(reviewsRouter);

export default router;
