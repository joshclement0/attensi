import request from 'supertest';
import app from '../app';

jest.mock('../models/player', () => ({
  Player: {
    weeklySummary: jest.fn(),
    impactReport:  jest.fn(),
  },
}));

import { Player } from '../models/player';

const MockPlayer = Player as unknown as {
  weeklySummary: jest.Mock;
  impactReport:  jest.Mock;
};

beforeEach(() => jest.clearAllMocks());

// ---------------------------------------------------------------------------

describe('GET /weekly_summary', () => {
  it('returns 200 with weekly data', async () => {
    MockPlayer.weeklySummary.mockResolvedValue([
      { id: 1, name: 'Alice', total_score: 1000, total_duration: 300 },
      { id: 2, name: 'Bob',   total_score: 300,  total_duration: 500 },
    ]);

    const res = await request(app).get('/weekly_summary?week=2026-04-07');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].name).toBe('Alice');
    expect(MockPlayer.weeklySummary).toHaveBeenCalledWith(expect.any(Date), 'score');
  });

  it('passes sort=duration to the model', async () => {
    MockPlayer.weeklySummary.mockResolvedValue([]);
    await request(app).get('/weekly_summary?week=2026-04-07&sort=duration');
    expect(MockPlayer.weeklySummary).toHaveBeenCalledWith(expect.any(Date), 'duration');
  });

  it('defaults to the current week when no week param is provided', async () => {
    MockPlayer.weeklySummary.mockResolvedValue([]);
    const res = await request(app).get('/weekly_summary');
    expect(res.status).toBe(200);
  });

  it('returns 400 for an invalid date format', async () => {
    const res = await request(app).get('/weekly_summary?week=not-a-date');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/invalid/i);
  });

  it('returns an empty array when no players have activity this week', async () => {
    MockPlayer.weeklySummary.mockResolvedValue([]);
    const res = await request(app).get('/weekly_summary');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});

// ---------------------------------------------------------------------------

describe('GET /impact_report', () => {
  it('returns 200 with impact data sorted by impact', async () => {
    MockPlayer.impactReport.mockResolvedValue([
      { id: 1, name: 'Alice', impact: 700 },
      { id: 2, name: 'Bob',   impact: 300 },
    ]);

    const res = await request(app).get('/impact_report');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].name).toBe('Alice');
    expect(res.body[0].impact).toBe(700);
  });

  it('returns an empty array when no players have playthroughs', async () => {
    MockPlayer.impactReport.mockResolvedValue([]);
    const res = await request(app).get('/impact_report');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});
