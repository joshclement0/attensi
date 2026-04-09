import { Router, Request, Response } from 'express';
import { Player, ValidationError } from '../models/player';
import { asyncHandler } from '../lib/asyncHandler';

const router = Router();

// GET /players
router.get('/', asyncHandler(async (_req: Request, res: Response) => {
  const players = await Player.findAll();
  res.json(players);
}));

// GET /players/:id
router.get('/:id', asyncHandler(async (req: Request, res: Response) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) { res.status(400).json({ error: 'Invalid player id' }); return; }

  const player = await Player.findById(id);
  if (!player) { res.status(404).json({ error: 'Player not found' }); return; }
  res.json(player);
}));

// POST /players
router.post('/', asyncHandler(async (req: Request, res: Response) => {
  try {
    const player = await Player.create(req.body.name);
    res.status(201).json(player);
  } catch (err) {
    if (err instanceof ValidationError) {
      res.status(422).json({ errors: err.errors });
    } else {
      throw err;
    }
  }
}));

export default router;
