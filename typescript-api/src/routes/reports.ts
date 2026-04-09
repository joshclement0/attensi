import { Router, Request, Response } from 'express';
import { Player } from '../models/player';
import { asyncHandler } from '../lib/asyncHandler';

const router = Router();

// GET /weekly_summary?week=2026-04-07&sort=score
router.get('/weekly_summary', asyncHandler(async (req: Request, res: Response) => {
  const weekParam = req.query.week as string | undefined;
  const sortParam = req.query.sort as string | undefined;

  const date = weekParam ? new Date(weekParam) : new Date();
  if (isNaN(date.getTime())) {
    res.status(400).json({ error: 'Invalid week date format. Use YYYY-MM-DD.' });
    return;
  }

  const sortBy: 'score' | 'duration' =
    sortParam === 'duration' ? 'duration' : 'score';

  const rows = await Player.weeklySummary(date, sortBy);
  res.json(rows);
}));

// GET /impact_report
router.get('/impact_report', asyncHandler(async (_req: Request, res: Response) => {
  const rows = await Player.impactReport();
  res.json(rows);
}));

// GET /weekly_impact_report?week=2026-04-07
router.get('/weekly_impact_report', asyncHandler(async (req: Request, res: Response) => {
  const weekParam = req.query.week as string | undefined;

  const date = weekParam ? new Date(weekParam) : new Date();
  if (isNaN(date.getTime())) {
    res.status(400).json({ error: 'Invalid week date format. Use YYYY-MM-DD.' });
    return;
  }

  const rows = await Player.weeklyImpactReport(date);
  res.json(rows);
}));

export default router;
