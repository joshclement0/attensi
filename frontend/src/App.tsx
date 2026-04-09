import { Routes, Route, Link } from 'react-router-dom';
import PlayersPage from './pages/PlayersPage';
import PlayerPage from './pages/PlayerPage';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
const apiHost = new URL(API_URL).host;

export default function App() {
  return (
    <>
      <nav>
        <Link to="/" className="brand">Attensi</Link>
        <Link to="/">Players</Link>
        <span className="muted" style={{ marginLeft: 'auto', fontSize: '0.8rem' }}>
          API: <code style={{ color: 'var(--accent)' }}>{apiHost}</code>
        </span>
      </nav>
      <Routes>
        <Route path="/"               element={<PlayersPage />} />
        <Route path="/players/:id"    element={<PlayerPage />} />
      </Routes>
    </>
  );
}
