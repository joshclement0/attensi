import { Router, Request, Response } from 'express';
import { Player, ValidationError } from '../models/player';
import { Playthrough } from '../models/playthrough';
import { asyncHandler } from '../lib/asyncHandler';

const router = Router({ mergeParams: true });

// GET /players/:playerId/playthroughs
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const playerId = parseInt(req.params.playerId, 10);
  if (isNaN(playerId)) { res.status(400).json({ error: 'Invalid player id' }); return; }

  const player = await Player.findById(playerId);
  if (!player) { res.status(404).json({ error: 'Player not found' }); return; }

  const playthroughs = await Playthrough.forPlayer(playerId);
  res.json(playthroughs);
}));

// POST /players/:playerId/playthroughs
router.post('/', asyncHandler(async (req: Request, res: Response) => {
  const playerId = parseInt(req.params.playerId, 10);
  if (isNaN(playerId)) { res.status(400).json({ error: 'Invalid player id' }); return; }

  const player = await Player.findById(playerId);
  if (!player) { res.status(404).json({ error: 'Player not found' }); return; }

  try {
    const { playthrough, newPersonalBest, personalBestImprovement } = await Playthrough.create(playerId, {
      startedAt: req.body.started_at,
      score:     req.body.score,
      timeSpent: req.body.time_spent,
    });
    const responseBody: Record<string, unknown> = {
      ...playthrough.toJSON(),
      new_personal_best: newPersonalBest,
    };
    if (newPersonalBest && personalBestImprovement !== null) {
      responseBody.personal_best_improvement = personalBestImprovement;
    }
    res.status(201).json(responseBody);
  } catch (err) {
    if (err instanceof ValidationError) {
      res.status(422).json({ errors: err.errors });
    } else {
      throw err;
    }
  }
}));

export default router;
