import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { Plus, Trash2 } from 'lucide-react';

export default function CompanyManager({ session }) {
  const [companies, setCompanies] = useState([]);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchCompanies();
  }, []);

  const [error, setError] = useState(null);

  const fetchCompanies = async () => {
    try {
      const { data, error } = await supabase.from('companies').select('*').order('created_at', { ascending: false });
      if (error) {
        console.error("Fetch Error:", error);
        setError(error.message);
      }
      if (data) setCompanies(data);
    } catch (err) {
      console.error("Fetch Exception:", err);
      setError(err.message);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const { error } = await supabase.from('companies').insert([{ name }]);
      if (error) {
        console.error("Insert Error:", error);
        setError(error.message);
      } else {
        setName('');
        await fetchCompanies();
      }
    } catch (err) {
      console.error("Insert Exception:", err);
      setError(err.message);
    }
    setLoading(false);
  };

  const handleDelete = async (id) => {
    if (!confirm('Excluir empresa?')) return;
    await supabase.from('companies').delete().eq('id', id);
    await fetchCompanies();
  };

  return (
    <div className="max-w-4xl mx-auto p-6">
      <h2 className="text-2xl font-bold mb-6">Gestão de Empresas</h2>
      {error && <div className="bg-red-100 text-red-700 p-3 rounded mb-4">{error}</div>}
      <form onSubmit={handleCreate} className="flex gap-4 mb-8">
        <input
          type="text"
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="Nome da empresa..."
          className="flex-1 p-2 border border-slate-300 rounded"
        />
        <button type="submit" disabled={loading} className="px-4 py-2 bg-teal-600 text-white rounded hover:bg-teal-700 flex items-center gap-2">
          <Plus className="w-4 h-4" /> Adicionar
        </button>
      </form>

      <div className="bg-white rounded shadow">
        {companies.map(company => (
          <div key={company.id} className="p-4 border-b border-slate-100 flex justify-between items-center hover:bg-slate-50">
            <span className="font-medium">{company.name}</span>
            <button onClick={() => handleDelete(company.id)} className="text-red-500 p-2 hover:bg-red-50 rounded">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
        {companies.length === 0 && <div className="p-4 text-slate-500 text-center">Nenhuma empresa cadastrada.</div>}
      </div>
    </div>
  );
}
