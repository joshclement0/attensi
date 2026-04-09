import { useState, useEffect, useCallback } from 'react';
import { api, WeeklySummaryRow, ImpactReportRow, WeeklyImpactRow, ApiError } from '../api';

interface Props {
  playerId: number;
  playerName: string;
}

// Returns the ISO date string for the Monday of the given week offset (0 = current week)
function getWeekDate(offset = 0): string {
  const d = new Date();
  const day = d.getDay() === 0 ? 6 : d.getDay() - 1; // Mon = 0
  d.setDate(d.getDate() - day + offset * 7);
  return d.toISOString().slice(0, 10);
}

export default function StatsTab({ playerId, playerName }: Props) {
  const [weekOffset, setWeekOffset]     = useState(0);
  const [sortBy, setSortBy]             = useState<'score' | 'duration'>('score');
  const [weekly, setWeekly]             = useState<WeeklySummaryRow[]>([]);
  const [impact, setImpact]             = useState<ImpactReportRow[]>([]);
  const [weeklyImpact, setWeeklyImpact] = useState<WeeklyImpactRow[]>([]);
  const [loadingW, setLoadingW]         = useState(true);
  const [loadingI, setLoadingI]         = useState(true);
  const [loadingWI, setLoadingWI]       = useState(true);
  const [errorW, setErrorW]             = useState('');
  const [errorI, setErrorI]             = useState('');
  const [errorWI, setErrorWI]           = useState('');

  const weekDate = getWeekDate(weekOffset);

  const loadWeekly = useCallback(() => {
    setLoadingW(true);
    setErrorW('');
    api.reports.weeklySummary(weekDate, sortBy)
      .then(setWeekly)
      .catch(err => {
        if (err instanceof ApiError) setErrorW(`API ${err.status}`);
        else setErrorW('Failed to load weekly summary');
      })
      .finally(() => setLoadingW(false));
  }, [weekDate, sortBy]);

  const loadImpact = useCallback(() => {
    setLoadingI(true);
    setErrorI('');
    api.reports.impactReport()
      .then(setImpact)
      .catch(err => {
        if (err instanceof ApiError) setErrorI(`API ${err.status}`);
        else setErrorI('Failed to load impact report');
      })
      .finally(() => setLoadingI(false));
  }, []);

  const loadWeeklyImpact = useCallback(() => {
    setLoadingWI(true);
    setErrorWI('');
    api.reports.weeklyImpactReport(weekDate)
      .then(setWeeklyImpact)
      .catch(err => {
        if (err instanceof ApiError) setErrorWI(`API ${err.status}`);
        else setErrorWI('Failed to load weekly impact report');
      })
      .finally(() => setLoadingWI(false));
  }, [weekDate]);

  useEffect(() => { loadWeekly(); }, [loadWeekly]);
  useEffect(() => { loadImpact(); }, [loadImpact]);
  useEffect(() => { loadWeeklyImpact(); }, [loadWeeklyImpact]);

  const playerWeekRow    = weekly.find(r => r.id === playerId);
  const playerImpact     = impact.find(r => r.id === playerId);
  const playerRank       = impact.findIndex(r => r.id === playerId) + 1;
  const playerWeekImpact = weeklyImpact.find(r => r.id === playerId);
  const playerWeekRank   = weeklyImpact.findIndex(r => r.id === playerId) + 1;

  const weekLabel = weekOffset === 0
    ? 'This week'
    : weekOffset === -1
    ? 'Last week'
    : `Week of ${weekDate}`;

  return (
    <div>
      {/* ── Player summary cards ─────────────────────────────────── */}
      <div className="row" style={{ marginBottom: '2rem' }}>
        <div className="card" style={{ flex: 1 }}>
          <div className="muted" style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.4rem' }}>
            This week — score
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>
            {loadingW ? '—' : playerWeekRow ? playerWeekRow.total_score.toLocaleString() : '0'}
          </div>
        </div>
        <div className="card" style={{ flex: 1 }}>
          <div className="muted" style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.4rem' }}>
            This week — time
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>
            {loadingW ? '—' : playerWeekRow ? `${playerWeekRow.total_duration}s` : '0s'}
          </div>
        </div>
        <div className="card" style={{ flex: 1 }}>
          <div className="muted" style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.4rem' }}>
            Impact score
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>
            {loadingI ? '—' : playerImpact ? playerImpact.impact.toLocaleString() : 'N/A'}
          </div>
        </div>
        <div className="card" style={{ flex: 1 }}>
          <div className="muted" style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.4rem' }}>
            Impact rank
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>
            {loadingI ? '—' : playerRank > 0 ? `#${playerRank}` : 'N/A'}
          </div>
        </div>
        <div className="card" style={{ flex: 1 }}>
          <div className="muted" style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.4rem' }}>
            Weekly impact
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>
            {loadingWI ? '—' : playerWeekImpact ? playerWeekImpact.weekly_impact.toLocaleString() : 'N/A'}
          </div>
        </div>
        <div className="card" style={{ flex: 1 }}>
          <div className="muted" style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.4rem' }}>
            Weekly impact rank
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>
            {loadingWI ? '—' : playerWeekRank > 0 ? `#${playerWeekRank}` : 'N/A'}
          </div>
        </div>
      </div>

      {/* ── Weekly Summary ───────────────────────────────────────── */}
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--gap)', flexWrap: 'wrap', gap: '0.75rem' }}>
          <h2 style={{ margin: 0 }}>Weekly summary — {weekLabel}</h2>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <button className="btn btn-ghost" style={{ padding: '0.35rem 0.75rem' }} onClick={() => setWeekOffset(w => w - 1)}>← Prev</button>
            <button className="btn btn-ghost" style={{ padding: '0.35rem 0.75rem' }} onClick={() => setWeekOffset(0)}>Now</button>
            <button className="btn btn-ghost" style={{ padding: '0.35rem 0.75rem' }} onClick={() => setWeekOffset(w => w + 1)} disabled={weekOffset >= 0}>Next →</button>
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as 'score' | 'duration')}
              style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 6, padding: '0.35rem 0.6rem', color: 'var(--text)', fontSize: '0.88rem' }}
            >
              <option value="score">Sort: score</option>
              <option value="duration">Sort: duration</option>
            </select>
            <button className="btn btn-ghost" style={{ padding: '0.35rem 0.75rem' }} onClick={loadWeekly}>↻</button>
          </div>
        </div>
        {errorW && <div className="alert alert-error">{errorW}</div>}
        {loadingW ? (
          <div className="center"><span className="spinner" /></div>
        ) : weekly.length === 0 ? (
          <p className="muted">No playthroughs recorded for this week.</p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>#</th>
                <th>Player</th>
                <th>Total score</th>
                <th>Total time (s)</th>
              </tr>
            </thead>
            <tbody>
              {weekly.map((row, i) => (
                <tr key={row.id} style={row.id === playerId ? { background: 'rgba(124,106,247,0.08)' } : undefined}>
                  <td><span className="muted">{i + 1}</span></td>
                  <td>
                    {row.name}
                    {row.id === playerId && <span className="badge" style={{ marginLeft: '0.5rem' }}>you</span>}
                  </td>
                  <td>{row.total_score.toLocaleString()}</td>
                  <td>{row.total_duration.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* ── Weekly Impact Report ─────────────────────────────────── */}
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--gap)', flexWrap: 'wrap', gap: '0.75rem' }}>
          <h2 style={{ margin: 0 }}>Weekly impact — {weekLabel}</h2>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <button className="btn btn-ghost" style={{ padding: '0.35rem 0.75rem' }} onClick={() => setWeekOffset(w => w - 1)}>← Prev</button>
            <button className="btn btn-ghost" style={{ padding: '0.35rem 0.75rem' }} onClick={() => setWeekOffset(0)}>Now</button>
            <button className="btn btn-ghost" style={{ padding: '0.35rem 0.75rem' }} onClick={() => setWeekOffset(w => w + 1)} disabled={weekOffset >= 0}>Next →</button>
            <button className="btn btn-ghost" style={{ padding: '0.35rem 0.75rem' }} onClick={loadWeeklyImpact}>↻</button>
          </div>
        </div>
        <p className="muted" style={{ marginBottom: '1rem', fontSize: '0.82rem' }}>
          Weekly impact = last score − first score within the week. Can be negative. Sorted descending.
        </p>
        {errorWI && <div className="alert alert-error">{errorWI}</div>}
        {loadingWI ? (
          <div className="center"><span className="spinner" /></div>
        ) : weeklyImpact.length === 0 ? (
          <p className="muted">No playthroughs recorded for this week.</p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Player</th>
                <th>Weekly impact</th>
              </tr>
            </thead>
            <tbody>
              {weeklyImpact.map((row, i) => (
                <tr key={row.id} style={row.id === playerId ? { background: 'rgba(124,106,247,0.08)' } : undefined}>
                  <td><span className="muted">#{i + 1}</span></td>
                  <td>
                    {row.name}
                    {row.id === playerId && <span className="badge" style={{ marginLeft: '0.5rem' }}>you</span>}
                  </td>
                  <td style={{ fontWeight: row.id === playerId ? 700 : undefined }}>{row.weekly_impact.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* ── Impact Report ────────────────────────────────────────── */}
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--gap)' }}>
          <h2 style={{ margin: 0 }}>Impact report</h2>
          <button className="btn btn-ghost" style={{ padding: '0.35rem 0.75rem' }} onClick={loadImpact}>↻</button>
        </div>
        <p className="muted" style={{ marginBottom: '1rem', fontSize: '0.82rem' }}>
          Impact = best score − first recorded score. Sorted descending.
        </p>
        {errorI && <div className="alert alert-error">{errorI}</div>}
        {loadingI ? (
          <div className="center"><span className="spinner" /></div>
        ) : impact.length === 0 ? (
          <p className="muted">No playthroughs recorded yet.</p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Player</th>
                <th>Impact</th>
              </tr>
            </thead>
            <tbody>
              {impact.map((row, i) => (
                <tr key={row.id} style={row.id === playerId ? { background: 'rgba(124,106,247,0.08)' } : undefined}>
                  <td><span className="muted">#{i + 1}</span></td>
                  <td>
                    {row.name}
                    {row.id === playerId && <span className="badge" style={{ marginLeft: '0.5rem' }}>you</span>}
                  </td>
                  <td style={{ fontWeight: row.id === playerId ? 700 : undefined }}>{row.impact.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
