const BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

export class ApiError extends Error {
  constructor(public status: number, public body: unknown) {
    super(`HTTP ${status}`);
  }
}

// ---------- Types -----------------------------------------------------------

export interface Player {
  id: number;
  name: string;
  personal_best: number | null;
  created_at: string;
  updated_at: string;
}

export interface Playthrough {
  id: number;
  player_id: number;
  started_at: string;
  score: number;
  time_spent: number;
  created_at: string;
  updated_at: string;
  new_personal_best?: boolean;
  personal_best_improvement?: number | null;
}

export interface WeeklySummaryRow {
  id: number;
  name: string;
  total_score: number;
  total_duration: number;
}

export interface ImpactReportRow {
  id: number;
  name: string;
  impact: number;
}

export interface WeeklyImpactRow {
  id: number;
  name: string;
  weekly_impact: number;
}

// ---------- Players ---------------------------------------------------------

export const api = {
  players: {
    list(): Promise<Player[]> {
      return request<Player[]>('/players');
    },
    get(id: number): Promise<Player> {
      return request<Player>(`/players/${id}`);
    },
    create(name: string): Promise<Player> {
      return request<Player>('/players', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
    },
  },

  // ---------- Playthroughs --------------------------------------------------

  playthroughs: {
    create(
      playerId: number,
      data: { started_at: string; score: number; time_spent: number }
    ): Promise<Playthrough> {
      return request<Playthrough>(`/players/${playerId}/playthroughs`, {
        method: 'POST',
        body: JSON.stringify(data),
      });
    },
  },

  // ---------- Reports -------------------------------------------------------

  reports: {
    weeklySummary(week?: string, sort?: 'score' | 'duration'): Promise<WeeklySummaryRow[]> {
      const params = new URLSearchParams();
      if (week) params.set('week', week);
      if (sort) params.set('sort', sort);
      const qs = params.toString() ? `?${params}` : '';
      return request<WeeklySummaryRow[]>(`/weekly_summary${qs}`);
    },
    impactReport(): Promise<ImpactReportRow[]> {
      return request<ImpactReportRow[]>('/impact_report');
    },
    weeklyImpactReport(week?: string): Promise<WeeklyImpactRow[]> {
      const params = new URLSearchParams();
      if (week) params.set('week', week);
      const qs = params.toString() ? `?${params}` : '';
      return request<WeeklyImpactRow[]>(`/weekly_impact_report${qs}`);
    },
  },
};
