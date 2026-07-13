import React, { useEffect, useState } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate, Link } from "react-router-dom";
import { supabase } from "./lib/supabase";
import Auth from "./components/Auth";
import Dashboard from "./Dashboard";
import CompanyManager from "./components/CompanyManager";
import TeamManager from "./components/TeamManager";
import CollaboratorManager from "./components/CollaboratorManager";
import { LogOut } from "lucide-react";

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  if (loading) {
    return <div className="flex h-screen items-center justify-center">Carregando...</div>;
  }

  if (!session) {
    return <Auth />;
  }

  return (
    <Router>
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-teal-500 to-indigo-500">
              Gestor Pro
            </h1>
            <nav className="flex gap-4">
              <Link to="/" className="text-sm font-medium text-slate-600 hover:text-slate-900">
                Projetos
              </Link>
              <Link to="/companies" className="text-sm font-medium text-slate-600 hover:text-slate-900">
                Empresas
              </Link>
              <Link to="/teams" className="text-sm font-medium text-slate-600 hover:text-slate-900">
                Times
              </Link>
              <Link to="/collaborators" className="text-sm font-medium text-slate-600 hover:text-slate-900">
                Colaboradores
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-slate-500">{session.user.email}</span>
            <button
              onClick={() => supabase.auth.signOut()}
              className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-md transition-colors"
              title="Sair"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </header>

        <main className="flex-1">
          <Routes>
            <Route path="/" element={<Dashboard session={session} />} />
            <Route path="/companies" element={<CompanyManager session={session} />} />
            <Route path="/teams" element={<TeamManager session={session} />} />
            <Route path="/collaborators" element={<CollaboratorManager session={session} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </Router>
  );
}
