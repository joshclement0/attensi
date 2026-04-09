import { useState } from 'react';
import { api, ApiError } from '../api';

interface Props {
  playerId: number;
}

export default function CheckpointTab({ playerId }: Props) {
  const now = new Date();
  // Default started_at to current time rounded back 10 minutes
  const defaultStart = new Date(now.getTime() - 10 * 60 * 1000)
    .toISOString()
    .slice(0, 16); // "YYYY-MM-DDTHH:mm" for datetime-local input

  const [startedAt, setStartedAt] = useState(defaultStart);
  const [score,     setScore]     = useState('');
  const [timeSpent, setTimeSpent] = useState('');
  const [saving,    setSaving]    = useState(false);
  const [error,     setError]     = useState('');
  const [success,   setSuccess]   = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!startedAt) { setError('started_at is required'); return; }
    if (score === '') { setError('score is required'); return; }
    if (timeSpent === '') { setError('time_spent is required'); return; }

    const scoreNum     = parseInt(score, 10);
    const timeSpentNum = parseInt(timeSpent, 10);

    if (isNaN(scoreNum) || scoreNum < 0)     { setError('Score must be a non-negative integer'); return; }
    if (isNaN(timeSpentNum) || timeSpentNum < 0) { setError('Time spent must be a non-negative integer'); return; }

    setSaving(true);
    try {
      const pt = await api.playthroughs.create(playerId, {
        started_at: new Date(startedAt).toISOString(),
        score:      scoreNum,
        time_spent: timeSpentNum,
      });
      const pbNote = pt.new_personal_best
        ? ` New personal best improvement: ${pt.personal_best_improvement}!`
        : pt.personal_best_improvement !== null && pt.personal_best_improvement !== undefined
          ? ` Personal best improvement stands at ${pt.personal_best_improvement}.`
          : '';
      setSuccess(`Checkpoint saved — score ${pt.score}, ${pt.time_spent}s recorded at ${new Date(pt.created_at).toLocaleString()}.${pbNote}`);
      setScore('');
      setTimeSpent('');
    } catch (err) {
      if (err instanceof ApiError) {
        const msg = (err.body as any)?.errors?.join(', ') || err.message;
        setError(msg);
      } else {
        setError('Unexpected error');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <h2>Record checkpoint</h2>
      <p className="muted" style={{ marginBottom: '1.25rem' }}>
        Submit a checkpoint event. <code>started_at</code> is the moment the player began this segment.
        The server timestamps receipt automatically.
      </p>

      {error   && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="row">
        <div className="field">
          <label htmlFor="started-at">Segment started at</label>
          <input
            id="started-at"
            type="datetime-local"
            value={startedAt}
            onChange={e => setStartedAt(e.target.value)}
          />
        </div>
      </div>

      <div className="row" style={{ marginTop: '1rem' }}>
        <div className="field">
          <label htmlFor="score">Score</label>
          <input
            id="score"
            type="number"
            min={0}
            placeholder="0"
            value={score}
            onChange={e => setScore(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="time-spent">Time spent (seconds)</label>
          <input
            id="time-spent"
            type="number"
            min={0}
            placeholder="0"
            value={timeSpent}
            onChange={e => setTimeSpent(e.target.value)}
          />
        </div>
      </div>

      <div style={{ marginTop: '1.25rem' }}>
        <button className="btn btn-primary" type="submit" disabled={saving}>
          {saving ? <span className="spinner" /> : 'Save checkpoint'}
        </button>
      </div>
    </form>
  );
}
