import request from 'supertest';
import app from '../app';

jest.mock('../models/player', () => ({
  ValidationError: jest.requireActual('../models/player').ValidationError,
  Player: {
    findAll:  jest.fn(),
    findById: jest.fn(),
    create:   jest.fn(),
  },
}));

import { Player, ValidationError } from '../models/player';

// Cast to expose jest.Mock methods without losing type safety on the shape
const MockPlayer = Player as unknown as {
  findAll:  jest.Mock;
  findById: jest.Mock;
  create:   jest.Mock;
};

beforeEach(() => jest.clearAllMocks());

// ---------------------------------------------------------------------------

describe('GET /players', () => {
  it('returns 200 with an empty array', async () => {
    MockPlayer.findAll.mockResolvedValue([]);
    const res = await request(app).get('/players');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('returns the player list', async () => {
    MockPlayer.findAll.mockResolvedValue([
      { id: 1, name: 'Alice', created_at: new Date(), updated_at: new Date() },
      { id: 2, name: 'Bob',   created_at: new Date(), updated_at: new Date() },
    ]);
    const res = await request(app).get('/players');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].name).toBe('Alice');
  });
});

// ---------------------------------------------------------------------------

describe('GET /players/:id', () => {
  it('returns 200 with the player', async () => {
    MockPlayer.findById.mockResolvedValue({ id: 1, name: 'Alice' });
    const res = await request(app).get('/players/1');
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(1);
    expect(res.body.name).toBe('Alice');
  });

  it('returns 404 when the player is not found', async () => {
    MockPlayer.findById.mockResolvedValue(null);
    const res = await request(app).get('/players/99');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Player not found');
  });

  it('returns 400 for a non-numeric id', async () => {
    const res = await request(app).get('/players/abc');
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------

describe('POST /players', () => {
  it('creates a player and returns 201', async () => {
    const created = { id: 5, name: 'Bob', created_at: new Date(), updated_at: new Date() };
    MockPlayer.create.mockResolvedValue(created);

    const res = await request(app)
      .post('/players')
      .send({ name: 'Bob' })
      .set('Content-Type', 'application/json');

    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Bob');
    expect(MockPlayer.create).toHaveBeenCalledWith('Bob');
  });

  it('returns 422 on validation error', async () => {
    MockPlayer.create.mockRejectedValue(new ValidationError(["Name can't be blank"]));

    const res = await request(app)
      .post('/players')
      .send({ name: '' })
      .set('Content-Type', 'application/json');

    expect(res.status).toBe(422);
    expect(res.body.errors).toContain("Name can't be blank");
  });
});
