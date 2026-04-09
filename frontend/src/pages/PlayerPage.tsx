import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api, Player, ApiError } from '../api';
import CheckpointTab from '../components/CheckpointTab';
import StatsTab from '../components/StatsTab';

type Tab = 'checkpoint' | 'stats';

export default function PlayerPage() {
  const { id } = useParams<{ id: string }>();
  const playerId = parseInt(id ?? '', 10);

  const [player,  setPlayer]  = useState<Player | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');
  const [tab,     setTab]     = useState<Tab>('checkpoint');

  useEffect(() => {
    if (isNaN(playerId)) { setError('Invalid player ID'); setLoading(false); return; }
    api.players.get(playerId)
      .then(setPlayer)
      .catch(err => {
        if (err instanceof ApiError && err.status === 404) setError('Player not found');
        else setError('Could not load player');
      })
      .finally(() => setLoading(false));
  }, [playerId]);

  if (loading) return <div className="center" style={{ paddingTop: '4rem' }}><span className="spinner" /></div>;

  if (error || !player) {
    return (
      <div className="page">
        <Link to="/" className="back-link">← All players</Link>
        <div className="alert alert-error">{error || 'Unknown error'}</div>
      </div>
    );
  }

  return (
    <div className="page">
      <Link to="/" className="back-link">← All players</Link>
      <h1>{player.name}</h1>
      <p className="subtitle">Player #{player.id} · joined {new Date(player.created_at).toLocaleDateString()}{player.personal_best != null ? ` · PB: ${player.personal_best}` : ''}</p>

      <div className="tabs">
        <button
          className={`tab-btn ${tab === 'checkpoint' ? 'active' : ''}`}
          onClick={() => setTab('checkpoint')}
        >
          Record checkpoint
        </button>
        <button
          className={`tab-btn ${tab === 'stats' ? 'active' : ''}`}
          onClick={() => setTab('stats')}
        >
          Stats &amp; reports
        </button>
      </div>

      <div className="card">
        {tab === 'checkpoint' && <CheckpointTab playerId={player.id} />}
        {tab === 'stats'      && <StatsTab playerId={player.id} playerName={player.name} />}
      </div>
    </div>
  );
}
