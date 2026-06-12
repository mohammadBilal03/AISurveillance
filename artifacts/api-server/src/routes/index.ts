import { Router, type IRouter } from "express";
import healthRouter from "./health";
import camerasRouter from "./cameras";
import videosRouter from "./videos";
import entitiesRouter from "./entities";
import mapRouter from "./map";
import statsRouter from "./stats";

const router: IRouter = Router();

router.use(healthRouter);
router.use(camerasRouter);
router.use(videosRouter);
router.use(entitiesRouter);
router.use(mapRouter);
router.use(statsRouter);

export default router;
