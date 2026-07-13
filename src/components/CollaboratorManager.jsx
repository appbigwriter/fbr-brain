import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { Plus, Trash2 } from 'lucide-react';

export default function CollaboratorManager({ session }) {
  const [collaborators, setCollaborators] = useState([]);
  const [name, setName] = useState('');
  const [isAgent, setIsAgent] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchCollaborators();
  }, []);

  const [error, setError] = useState(null);

  const fetchCollaborators = async () => {
    const { data, error } = await supabase.from('collaborators').select('*').order('created_at', { ascending: false });
    if (error) console.error("Fetch Error:", error);
    if (data) setCollaborators(data);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    setError(null);
    const { error } = await supabase.from('collaborators').insert([{ name, is_agent: isAgent }]);
    if (error) {
      console.error("Insert Error:", error);
      setError(error.message);
    } else {
      setName('');
      setIsAgent(false);
      await fetchCollaborators();
    }
    setLoading(false);
  };

  const handleDelete = async (id) => {
    if (!confirm('Excluir colaborador?')) return;
    await supabase.from('collaborators').delete().eq('id', id);
    await fetchCollaborators();
  };

  return (
    <div className="max-w-4xl mx-auto p-6">
      <h2 className="text-2xl font-bold mb-6">Gestão de Colaboradores</h2>
      {error && <div className="bg-red-100 text-red-700 p-3 rounded mb-4">{error}</div>}
      <form onSubmit={handleCreate} className="flex gap-4 mb-8 bg-white p-4 rounded shadow">
        <div className="flex-1 space-y-4">
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Nome do colaborador..."
            className="w-full p-2 border border-slate-300 rounded"
          />
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={isAgent} onChange={e => setIsAgent(e.target.checked)} />
            <span>É um Agente Virtual?</span>
          </label>
        </div>
        <button type="submit" disabled={loading} className="px-4 py-2 bg-teal-600 text-white rounded hover:bg-teal-700 flex items-center gap-2 self-start">
          <Plus className="w-4 h-4" /> Adicionar
        </button>
      </form>

      <div className="bg-white rounded shadow">
        {collaborators.map(collab => (
          <div key={collab.id} className="p-4 border-b border-slate-100 flex justify-between items-center hover:bg-slate-50">
            <div>
              <span className="font-medium">{collab.name}</span>
              {collab.is_agent && <span className="ml-2 text-xs bg-indigo-100 text-indigo-700 px-2 py-1 rounded">Agente Virtual</span>}
            </div>
            <button onClick={() => handleDelete(collab.id)} className="text-red-500 p-2 hover:bg-red-50 rounded">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
        {collaborators.length === 0 && <div className="p-4 text-slate-500 text-center">Nenhum colaborador cadastrado.</div>}
      </div>
    </div>
  );
}
