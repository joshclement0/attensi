import request from 'supertest';
import app from '../app';

jest.mock('../models/player', () => ({
  ValidationError: jest.requireActual('../models/player').ValidationError,
  Player: {
    findById: jest.fn(),
  },
}));

jest.mock('../models/playthrough', () => ({
  Playthrough: {
    forPlayer: jest.fn(),
    create:    jest.fn(),
  },
}));

import { Player, ValidationError } from '../models/player';
import { Playthrough } from '../models/playthrough';

const MockPlayer     = Player     as unknown as { findById: jest.Mock };
const MockPlaythrough = Playthrough as unknown as { forPlayer: jest.Mock; create: jest.Mock };

const mockPlayer = { id: 1, name: 'Alice' };
const validBody  = { started_at: '2026-04-08T10:00:00Z', score: 850, time_spent: 300 };

beforeEach(() => jest.clearAllMocks());

// ---------------------------------------------------------------------------

describe('GET /players/:playerId/playthroughs', () => {
  it('returns 200 with an empty array when player has no playthroughs', async () => {
    MockPlayer.findById.mockResolvedValue(mockPlayer);
    MockPlaythrough.forPlayer.mockResolvedValue([]);

    const res = await request(app).get('/players/1/playthroughs');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
    expect(MockPlaythrough.forPlayer).toHaveBeenCalledWith(1);
  });

  it('returns 200 with the playthroughs list', async () => {
    MockPlayer.findById.mockResolvedValue(mockPlayer);
    MockPlaythrough.forPlayer.mockResolvedValue([
      { id: 10, player_id: 1, score: 850, time_spent: 300 },
    ]);

    const res = await request(app).get('/players/1/playthroughs');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].score).toBe(850);
  });

  it('returns 404 when the player does not exist', async () => {
    MockPlayer.findById.mockResolvedValue(null);
    const res = await request(app).get('/players/99/playthroughs');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Player not found');
  });

  it('returns 400 for a non-numeric player id', async () => {
    const res = await request(app).get('/players/abc/playthroughs');
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------

describe('POST /players/:playerId/playthroughs', () => {
  it('creates a playthrough and returns 201 with new_personal_best', async () => {
    MockPlayer.findById.mockResolvedValue(mockPlayer);
    MockPlaythrough.create.mockResolvedValue({
      playthrough:              { toJSON: () => ({ id: 7, player_id: 1, ...validBody }) },
      newPersonalBest:          true,
      personalBestImprovement:  null,
    });

    const res = await request(app)
      .post('/players/1/playthroughs')
      .send(validBody)
      .set('Content-Type', 'application/json');

    expect(res.status).toBe(201);
    expect(res.body.score).toBe(850);
    expect(res.body.new_personal_best).toBe(true);
    expect(res.body).not.toHaveProperty('personal_best_improvement');
    expect(MockPlaythrough.create).toHaveBeenCalledWith(1, {
      startedAt: '2026-04-08T10:00:00Z',
      score:     850,
      timeSpent: 300,
    });
  });

  it('returns new_personal_best: false without personal_best_improvement when improvement is not a record', async () => {
    MockPlayer.findById.mockResolvedValue(mockPlayer);
    MockPlaythrough.create.mockResolvedValue({
      playthrough:              { toJSON: () => ({ id: 8, player_id: 1, ...validBody }) },
      newPersonalBest:          false,
      personalBestImprovement:  null,
    });

    const res = await request(app)
      .post('/players/1/playthroughs')
      .send(validBody)
      .set('Content-Type', 'application/json');

    expect(res.status).toBe(201);
    expect(res.body.new_personal_best).toBe(false);
    expect(res.body).not.toHaveProperty('personal_best_improvement');
  });

  it('returns 404 when the player does not exist', async () => {
    MockPlayer.findById.mockResolvedValue(null);
    const res = await request(app)
      .post('/players/99/playthroughs')
      .send(validBody)
      .set('Content-Type', 'application/json');
    expect(res.status).toBe(404);
  });

  it('returns 422 on validation error', async () => {
    MockPlayer.findById.mockResolvedValue(mockPlayer);
    MockPlaythrough.create.mockRejectedValue(
      new ValidationError(['score must be a non-negative integer'])
    );

    const res = await request(app)
      .post('/players/1/playthroughs')
      .send({ started_at: '2026-04-08T10:00:00Z', score: -1, time_spent: 60 })
      .set('Content-Type', 'application/json');

    expect(res.status).toBe(422);
    expect(res.body.errors).toContain('score must be a non-negative integer');
  });

  it('returns 400 for a non-numeric player id', async () => {
    const res = await request(app)
      .post('/players/abc/playthroughs')
      .send(validBody)
      .set('Content-Type', 'application/json');
    expect(res.status).toBe(400);
  });
});
