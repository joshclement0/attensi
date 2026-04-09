import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, Player, ApiError } from '../api';

export default function PlayersPage() {
  const [players, setPlayers]   = useState<Player[]>([]);
  const [loading, setLoading]   = useState(true);
  const [name, setName]         = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError]       = useState('');
  const [success, setSuccess]   = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    api.players.list()
      .then(setPlayers)
      .catch(() => setError('Could not load players — is the API running?'))
      .finally(() => setLoading(false));
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!name.trim()) { setError('Name is required'); return; }
    setCreating(true);
    try {
      const player = await api.players.create(name.trim());
      setPlayers(prev => [player, ...prev]);
      setName('');
      setSuccess(`Player "${player.name}" created`);
      setTimeout(() => navigate(`/players/${player.id}`), 800);
    } catch (err) {
      if (err instanceof ApiError) {
        const msg = (err.body as any)?.errors?.join(', ') || err.message;
        setError(msg);
      } else {
        setError('Unexpected error');
      }
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="page">
      <h1>Players</h1>
      <p className="subtitle">Select a player to view their stats, or create a new one below.</p>

      {/* Create form */}
      <div className="card" style={{ marginBottom: '2rem' }}>
        <h2>New player</h2>
        {error   && <div className="alert alert-error">{error}</div>}
        {success && <div className="alert alert-success">{success}</div>}
        <form onSubmit={handleCreate}>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field">
              <label htmlFor="player-name">Name</label>
              <input
                id="player-name"
                type="text"
                placeholder="e.g. Alice"
                value={name}
                onChange={e => setName(e.target.value)}
                maxLength={255}
                autoComplete="off"
              />
            </div>
            <button className="btn btn-primary" type="submit" disabled={creating} style={{ marginBottom: '0', flexShrink: 0 }}>
              {creating ? <span className="spinner" /> : '+ Create'}
            </button>
          </div>
        </form>
      </div>

      {/* Player list */}
      {loading ? (
        <div className="center"><span className="spinner" /></div>
      ) : players.length === 0 ? (
        <p className="muted">No players yet — create one above.</p>
      ) : (
        <div className="player-grid">
          {players.map(p => (
            <Link key={p.id} className="player-card" to={`/players/${p.id}`}>
              <div className="p-name">{p.name}</div>
              <div className="p-id">
                {p.personal_best != null ? `PB: ${p.personal_best}` : 'No plays yet'}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
