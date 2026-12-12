import { useEffect, useState } from 'react';
import { supabase } from './lib/supabaseClient';
import { APP_NAME } from './config';

interface Note {
  id: number;
  title: string;
  created_at?: string;
}

export function App() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState('');

  const handleLoadNotes = async () => {
    const { data, error } = await supabase
      .from('notes')
      .select('id, title, created_at')
      .order('id', { ascending: false });
    if (error) {
      setStatus(`Load error: ${error.message}`);
      return;
    }
    setNotes((data as Note[]) || []);
    setStatus(`Loaded ${(data || []).length} notes`);
  };

  useEffect(() => {
    handleLoadNotes();
  }, []);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    const { data, error } = await supabase
      .from('notes')
      .insert({ title: trimmed })
      .select('id, title, created_at');
    if (error) {
      setStatus(`Save error: ${error.message}`);
      return;
    }
    if (data && data.length > 0) {
      setNotes((prev) => [data[0] as Note, ...prev]);
    }
    setTitle('');
    setStatus(`Saved note: ${trimmed}`);
  };

  const handleDeleteNote = async (id: number) => {
    const { error } = await supabase.from('notes').delete().eq('id', id);
    if (!error) {
      setNotes((prev) => prev.filter((n) => n.id !== id));
      setStatus(`Deleted note ${id}`);
    }
  };

  const handleBrokenSync = () => {
    // Planted broken button: logs console error, makes no request, makes no DOM change
    console.error('Sync Backup failed: endpoint not configured');
  };

  return (
    <main style={{ maxWidth: 640, margin: '2rem auto', fontFamily: 'sans-serif' }}>
      <h1>{APP_NAME}</h1>
      <p data-testid="status">{status}</p>

      <form onSubmit={handleAddNote} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <input
          type="text"
          placeholder="Write a note..."
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button type="submit">Add Note</button>
      </form>

      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <button type="button" onClick={handleLoadNotes}>
          Refresh Notes
        </button>
        <button type="button" onClick={handleBrokenSync}>
          Sync Backup
        </button>
      </div>

      <ul>
        {notes.map((n) => (
          <li key={n.id} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span>{n.title}</span>
            <button type="button" onClick={() => handleDeleteNote(n.id)}>
              Delete Note
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}

export default App;
