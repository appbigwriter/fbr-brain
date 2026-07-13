import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  Folder, FolderOpen, FolderPlus, ChevronRight, Plus, X, Pencil, Trash2,
  LayoutGrid, List as ListIcon, Search, GripVertical, Layers, Check,
  Wallet, Receipt, TrendingUp, TrendingDown, CircleDollarSign, Calendar,
} from "lucide-react";
import { fetchAll, subscribeChanges, db } from "./lib/db";

/* ---------- Configuração de domínio ---------- */
const STATUSES = [
  { key: "todo",        label: "A fazer",      dot: "bg-slate-400",   text: "text-slate-600",   bar: "bg-slate-300",   soft: "bg-slate-50",   ring: "ring-slate-300" },
  { key: "in_progress", label: "Em progresso", dot: "bg-blue-500",    text: "text-blue-600",    bar: "bg-blue-400",    soft: "bg-blue-50/70", ring: "ring-blue-300" },
  { key: "review",      label: "Em revisão",   dot: "bg-amber-500",   text: "text-amber-600",   bar: "bg-amber-400",   soft: "bg-amber-50/70",ring: "ring-amber-300" },
  { key: "done",        label: "Concluído",    dot: "bg-emerald-500", text: "text-emerald-600", bar: "bg-emerald-400", soft: "bg-emerald-50/70", ring: "ring-emerald-300" },
];
const STATUS_MAP = Object.fromEntries(STATUSES.map((s) => [s.key, s]));

const PRIORITIES = [
  { key: "low",    label: "Baixa", dot: "bg-slate-300", text: "text-slate-500" },
  { key: "medium", label: "Média", dot: "bg-amber-400", text: "text-amber-600" },
  { key: "high",   label: "Alta",  dot: "bg-rose-500",  text: "text-rose-600" },
];
const PRIORITY_MAP = Object.fromEntries(PRIORITIES.map((p) => [p.key, p]));

const PROJECT_COLORS = ["#0d9488", "#4f46e5", "#db2777", "#ea580c", "#ca8a04", "#16a34a", "#0891b2", "#7c3aed", "#e11d48", "#2563eb"];

const COST_CATEGORIES = [
  { key: "labor",     label: "Mão de obra",     color: "#4f46e5" },
  { key: "software",  label: "Software",         color: "#0d9488" },
  { key: "services",  label: "Serviços",         color: "#db2777" },
  { key: "materials", label: "Materiais",        color: "#ea580c" },
  { key: "infra",     label: "Infraestrutura",   color: "#0891b2" },
  { key: "other",     label: "Outros",           color: "#64748b" },
];
const CAT_MAP = Object.fromEntries(COST_CATEGORIES.map((c) => [c.key, c]));

const brl = (n) => (Number(n) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = (d) => (d ? new Date(d + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }) : "");

// UUID v4 — usa crypto.randomUUID quando disponível (contexto seguro/HTTPS),
// com fallback para servir por HTTP em rede interna sem quebrar.
const uid = () => {
  try { if (globalThis.crypto?.randomUUID) return crypto.randomUUID(); } catch (_) {}
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
};
const shortId = (id) => (id || "").replace(/-/g, "").slice(-4).toUpperCase();
const nowIso = () => new Date().toISOString();
const ts = (x) => { const n = new Date(x).getTime(); return Number.isNaN(n) ? 0 : n; };

/* ================================================================ */
export default function Dashboard({ session }) {
  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [costs, setCosts] = useState([]);
  
  // New Relations
  const [companies, setCompanies] = useState([]);
  const [projectCompanies, setProjectCompanies] = useState([]);
  const [teams, setTeams] = useState([]);
  const [taskTeams, setTaskTeams] = useState([]);
  const [collaborators, setCollaborators] = useState([]);
  const [taskCollaborators, setTaskCollaborators] = useState([]);
  
  // Filters
  const [activeFilter, setActiveFilter] = useState({ type: null, value: null });

  const [loading, setLoading] = useState(true);

  const [selectedId, setSelectedId] = useState(null);
  const [view, setView] = useState("kanban");
  const [includeSub, setIncludeSub] = useState(true);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(() => new Set());

  const [projectModal, setProjectModal] = useState(null); // {mode, data}
  const [taskModal, setTaskModal] = useState(null);
  const [costModal, setCostModal] = useState(null);
  const [confirm, setConfirm] = useState(null); // {message, onYes}
  const [error, setError] = useState(null);

  const didInit = useRef(false);

  /* ---- carregar do Supabase + realtime ---- */
  const reload = useCallback(async () => {
    try {
      const data = await fetchAll();
      setProjects(data.projects);
      setTasks(data.tasks);
      setCosts(data.costs);
      
      setCompanies(data.companies || []);
      setProjectCompanies(data.project_companies || []);
      setTeams(data.teams || []);
      setTaskTeams(data.task_teams || []);
      setCollaborators(data.collaborators || []);
      setTaskCollaborators(data.task_collaborators || []);

      setError(null);
      return data;
    } catch (e) {
      console.error(e);
      setError("Não foi possível conectar ao banco de dados. Confira as variáveis do Supabase.");
      return null;
    }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const data = await reload();
      if (!alive) return;
      if (data && !didInit.current) {
        didInit.current = true;
        const firstTop = data.projects.find((p) => !p.parentId) || data.projects[0];
        if (firstTop) setSelectedId(firstTop.id);
        setExpanded(new Set(data.projects.filter((p) => !p.parentId).map((p) => p.id)));
      }
      setLoading(false);
    })();
    // Recarrega quando outro usuário altera algo (realtime)
    let timer = null;
    const unsub = subscribeChanges(() => {
      clearTimeout(timer);
      timer = setTimeout(() => reload(), 250);
    });
    return () => { alive = false; clearTimeout(timer); unsub(); };
  }, [reload]);

  // Reverte no banco: em caso de erro numa escrita, ressincroniza com o servidor.
  const guard = useCallback(async (promise) => {
    try { await promise; }
    catch (e) { console.error(e); setError("Falha ao salvar. Recarregando…"); reload(); }
  }, [reload]);

  /* ---- derivados ---- */
  const childrenOf = useCallback((pid) => {
    return projects
      .filter((p) => p.parentId === pid)
      .sort((a, b) => (a.position || 0) - (b.position || 0) || ts(a.createdAt) - ts(b.createdAt));
  }, [projects]);

  const descendantIds = useCallback((pid) => {
    const out = new Set([pid]);
    const walk = (id) => projects.filter((p) => p.parentId === id).forEach((c) => { out.add(c.id); walk(c.id); });
    walk(pid);
    return out;
  }, [projects]);

  const selected = projects.find((p) => p.id === selectedId) || null;

  const scopeIds = useMemo(() => {
    if (!selected) return new Set();
    return includeSub ? descendantIds(selected.id) : new Set([selected.id]);
  }, [selected, includeSub, descendantIds]);

  const scopedTasks = useMemo(() => {
    let list = tasks.filter((t) => scopeIds.has(t.projectId));
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((t) => t.title.toLowerCase().includes(q) || (t.description || "").toLowerCase().includes(q));
    }

    if (activeFilter.type === 'priority' && activeFilter.value) {
      list = list.filter(t => t.priority === activeFilter.value);
    } else if (activeFilter.type === 'company' && activeFilter.value) {
      const pIds = projectCompanies.filter(pc => pc.company_id === activeFilter.value).map(pc => pc.project_id);
      list = list.filter(t => pIds.includes(t.projectId));
    } else if (activeFilter.type === 'team' && activeFilter.value) {
      const tIds = taskTeams.filter(tt => tt.team_id === activeFilter.value).map(tt => tt.task_id);
      list = list.filter(t => tIds.includes(t.id));
    } else if (activeFilter.type === 'collaborator' && activeFilter.value) {
      const tIds = taskCollaborators.filter(tc => tc.collaborator_id === activeFilter.value).map(tc => tc.task_id);
      list = list.filter(t => tIds.includes(t.id));
    }

    return list.sort((a, b) => ts(a.createdAt) - ts(b.createdAt));
  }, [tasks, scopeIds, search, activeFilter, projectCompanies, taskTeams, taskCollaborators]);

  const progressFor = useCallback((pid) => {
    const ids = descendantIds(pid);
    const list = tasks.filter((t) => ids.has(t.projectId));
    const done = list.filter((t) => t.status === "done").length;
    return { done, total: list.length };
  }, [tasks, descendantIds]);

  const breadcrumb = useMemo(() => {
    const chain = [];
    let cur = selected;
    while (cur) { chain.unshift(cur); cur = projects.find((p) => p.id === cur.parentId); }
    return chain;
  }, [selected, projects]);

  /* ---- custos ---- */
  const rollupCost = useCallback((pid) => {
    const ids = descendantIds(pid);
    const budget = projects.filter((p) => ids.has(p.id)).reduce((s, p) => s + (p.budget || 0), 0);
    const realized = costs.filter((cc) => ids.has(cc.projectId)).reduce((s, cc) => s + (cc.amount || 0), 0);
    return { budget, realized };
  }, [projects, costs, descendantIds]);

  const scopedCosts = useMemo(
    () => costs.filter((cc) => scopeIds.has(cc.projectId)).sort((a, b) => (b.date || "").localeCompare(a.date || "") || ts(b.createdAt) - ts(a.createdAt)),
    [costs, scopeIds]
  );

  const costSummary = useMemo(() => {
    const budget = projects.filter((p) => scopeIds.has(p.id)).reduce((s, p) => s + (p.budget || 0), 0);
    const realized = scopedCosts.reduce((s, cc) => s + (cc.amount || 0), 0);
    return { budget, realized };
  }, [projects, scopeIds, scopedCosts]);

  const costByCategory = useMemo(() => {
    const m = {};
    scopedCosts.forEach((cc) => { m[cc.category] = (m[cc.category] || 0) + (cc.amount || 0); });
    return COST_CATEGORIES.map((cat) => ({ ...cat, total: m[cat.key] || 0 })).filter((x) => x.total > 0).sort((a, b) => b.total - a.total);
  }, [scopedCosts]);

  const costBreakdown = useMemo(() => {
    if (!selected) return [];
    const rows = [];
    const directRealized = costs.filter((cc) => cc.projectId === selected.id).reduce((s, cc) => s + (cc.amount || 0), 0);
    const directBudget = selected.budget || 0;
    if (directRealized > 0 || directBudget > 0)
      rows.push({ id: selected.id, name: "Custos diretos", color: selected.color, direct: true, budget: directBudget, realized: directRealized });
    if (includeSub) {
      childrenOf(selected.id).forEach((ch) => {
        const r = rollupCost(ch.id);
        if (r.realized > 0 || r.budget > 0) rows.push({ id: ch.id, name: ch.name, color: ch.color, ...r });
      });
    }
    return rows;
  }, [selected, costs, includeSub, childrenOf, rollupCost]);

  /* ---- ações projeto ---- */
  const saveProject = (form) => {
    const budget = form.budget === "" || form.budget == null ? null : Number(form.budget);
    if (form.id) {
      const updated = { id: form.id, name: form.name.trim(), color: form.color, parentId: form.parentId || null, budget, position: form.position || 0 };
      setProjects((ps) => ps.map((p) => (p.id === form.id ? { ...p, ...updated } : p)));
      guard(db.updateProject(updated));
    } else {
      const siblings = childrenOf(form.parentId);
      const nextPos = siblings.length > 0 ? Math.max(...siblings.map((s) => s.position || 0)) + 10 : 0;
      const np = { id: uid(), name: form.name.trim(), color: form.color, parentId: form.parentId || null, budget, position: nextPos, createdAt: nowIso() };
      setProjects((ps) => [...ps, np]);
      if (np.parentId) setExpanded((e) => new Set(e).add(np.parentId));
      setSelectedId(np.id);
      guard(db.insertProject(np));
    }
    setProjectModal(null);
  };

  /* ---- drag and drop de projetos ---- */
  const handleMoveProject = useCallback((draggedId, targetId, positionType) => {
    // positionType: 'before' | 'after' | 'inside'
    if (draggedId === targetId) return;

    // Evitar loops: Não permitir mover um projeto para dentro de si mesmo ou seus descendentes
    const invalidTargets = descendantIds(draggedId);
    if (invalidTargets.has(targetId)) {
      setError("Não é possível mover um projeto pai para dentro de um de seus subprojetos.");
      return;
    }

    const draggedProj = projects.find((p) => p.id === draggedId);
    if (!draggedProj) return;

    let newParentId = null;
    let siblingProjects = [];

    if (positionType === "inside") {
      newParentId = targetId;
      siblingProjects = projects.filter((p) => p.parentId === targetId && p.id !== draggedId);
    } else {
      const targetProj = projects.find((p) => p.id === targetId);
      newParentId = targetProj ? targetProj.parentId : null;
      siblingProjects = projects.filter((p) => p.parentId === newParentId && p.id !== draggedId)
        .sort((a, b) => (a.position || 0) - (b.position || 0) || ts(a.createdAt) - ts(b.createdAt));
    }

    let newPosition = 0;
    if (positionType === "inside") {
      newPosition = siblingProjects.length > 0 ? Math.max(...siblingProjects.map((s) => s.position || 0)) + 10 : 0;
    } else {
      const idx = siblingProjects.findIndex((p) => p.id === targetId);
      if (positionType === "before") {
        const prev = siblingProjects[idx - 1];
        const next = siblingProjects[idx];
        const prevPos = prev ? prev.position : (next ? next.position - 20 : 0);
        newPosition = (prevPos + next.position) / 2;
      } else if (positionType === "after") {
        const prev = siblingProjects[idx];
        const next = siblingProjects[idx + 1];
        const nextPos = next ? next.position : (prev ? prev.position + 20 : 0);
        newPosition = (prev.position + nextPos) / 2;
      }
    }

    const updatedProj = { ...draggedProj, parentId: newParentId, position: newPosition };

    // Atualizar estado em tela imediatamente
    setProjects((ps) => {
      const filtered = ps.filter((p) => p.id !== draggedId);
      return [...filtered, updatedProj].sort((a, b) => (a.position || 0) - (b.position || 0) || ts(a.createdAt) - ts(b.createdAt));
    });

    if (newParentId) {
      setExpanded((e) => new Set(e).add(newParentId));
    }

    // Persistir no Supabase
    guard(db.updateProject(updatedProj));
  }, [projects, descendantIds, guard]);

  const deleteProject = (pid) => {
    const ids = descendantIds(pid);
    setConfirm({
      message: `Excluir "${projects.find((p) => p.id === pid)?.name}"? Todos os subprojetos, tarefas e custos dentro dele também serão removidos.`,
      onYes: () => {
        setConfirm(null);
        setTasks((tsk) => tsk.filter((t) => !ids.has(t.projectId)));
        setCosts((cs) => cs.filter((cc) => !ids.has(cc.projectId)));
        setProjects((ps) => ps.filter((p) => !ids.has(p.id)));
        if (ids.has(selectedId)) {
          const remaining = projects.filter((p) => !ids.has(p.id));
          setSelectedId(remaining.find((p) => !p.parentId)?.id || remaining[0]?.id || null);
        }
        guard(db.deleteProject(pid)); // cascata no Postgres remove filhos/tarefas/custos
      },
    });
  };

  /* ---- ações tarefa ---- */
  const saveTask = (form) => {
    if (form.id) {
      const updated = { ...form, title: form.title.trim() };
      setTasks((tsk) => tsk.map((t) => (t.id === form.id ? { ...t, ...updated } : t)));
      guard(db.updateTask(updated));
    } else {
      const nt = { ...form, id: uid(), title: form.title.trim(), createdAt: nowIso() };
      setTasks((tsk) => [...tsk, nt]);
      guard(db.insertTask(nt));
    }
    setTaskModal(null);
  };
  const deleteTask = (id) => { setTasks((tsk) => tsk.filter((t) => t.id !== id)); guard(db.deleteTask(id)); };
  const setTaskStatus = (id, status) => { setTasks((tsk) => tsk.map((t) => (t.id === id ? { ...t, status } : t))); guard(db.patchTask(id, { status })); };

  const saveCost = (form) => {
    const clean = { ...form, amount: Number(form.amount) || 0, description: form.description.trim() };
    if (form.id) {
      setCosts((cs) => cs.map((cc) => (cc.id === form.id ? { ...cc, ...clean } : cc)));
      guard(db.updateCost(clean));
    } else {
      const nc = { ...clean, id: uid(), createdAt: nowIso() };
      setCosts((cs) => [...cs, nc]);
      guard(db.insertCost(nc));
    }
    setCostModal(null);
  };
  const deleteCost = (id) => { setCosts((cs) => cs.filter((cc) => cc.id !== id)); guard(db.deleteCost(id)); };

  const toggleExpand = (id) => setExpanded((e) => { const n = new Set(e); n.has(id) ? n.delete(id) : n.add(id); return n; });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen text-slate-400 font-mono text-sm" style={{ background: "#f5f6f8" }}>
        carregando painel…
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen text-slate-800" style={{ background: "#f5f6f8" }}>
      {/* Topbar */}
      <header className="flex items-center gap-3 px-4 h-14 bg-white border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-2 pr-3 mr-1 border-r border-slate-200">
          <div className="w-7 h-7 rounded-lg flex items-center justify-center text-white" style={{ background: "#0d9488" }}>
            <Layers size={16} />
          </div>
          <span className="font-semibold tracking-tight text-slate-900">Painel de Projetos</span>
        </div>
        <div className="relative flex-1 max-w-md flex items-center gap-2">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar tarefas..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-100 rounded-lg outline-none focus:ring-2 focus:ring-teal-500/40 placeholder:text-slate-400"
            />
          </div>
          
          <select
            value={activeFilter.type || ""}
            onChange={(e) => setActiveFilter({ type: e.target.value || null, value: null })}
            className="py-2 px-2 text-sm bg-slate-100 rounded-lg outline-none focus:ring-2 focus:ring-teal-500/40 text-slate-600"
          >
            <option value="">Filtros (Todos)</option>
            <option value="priority">Prioridade</option>
            <option value="company">Empresa</option>
            <option value="team">Time</option>
            <option value="collaborator">Colaborador</option>
          </select>

          {activeFilter.type === "priority" && (
            <select
              value={activeFilter.value || ""}
              onChange={(e) => setActiveFilter({ ...activeFilter, value: e.target.value })}
              className="py-2 px-2 text-sm bg-slate-100 rounded-lg outline-none focus:ring-2 focus:ring-teal-500/40 text-slate-600"
            >
              <option value="">(Selecione)</option>
              {PRIORITIES.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          )}
          
          {activeFilter.type === "company" && (
            <select
              value={activeFilter.value || ""}
              onChange={(e) => setActiveFilter({ ...activeFilter, value: e.target.value })}
              className="py-2 px-2 text-sm bg-slate-100 rounded-lg outline-none focus:ring-2 focus:ring-teal-500/40 text-slate-600"
            >
              <option value="">(Selecione)</option>
              {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}

          {activeFilter.type === "team" && (
            <select
              value={activeFilter.value || ""}
              onChange={(e) => setActiveFilter({ ...activeFilter, value: e.target.value })}
              className="py-2 px-2 text-sm bg-slate-100 rounded-lg outline-none focus:ring-2 focus:ring-teal-500/40 text-slate-600"
            >
              <option value="">(Selecione)</option>
              {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          )}

          {activeFilter.type === "collaborator" && (
            <select
              value={activeFilter.value || ""}
              onChange={(e) => setActiveFilter({ ...activeFilter, value: e.target.value })}
              className="py-2 px-2 text-sm bg-slate-100 rounded-lg outline-none focus:ring-2 focus:ring-teal-500/40 text-slate-600"
            >
              <option value="">(Selecione)</option>
              {collaborators.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
        </div>
        <div className="flex items-center bg-slate-100 rounded-lg p-0.5">
          <ViewBtn active={view === "kanban"} onClick={() => setView("kanban")} icon={<LayoutGrid size={15} />} label="Kanban" />
          <ViewBtn active={view === "list"} onClick={() => setView("list")} icon={<ListIcon size={15} />} label="Lista" />
          <ViewBtn active={view === "costs"} onClick={() => setView("costs")} icon={<Wallet size={15} />} label="Custos" />
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Rail de projetos */}
        <aside className="w-64 shrink-0 bg-white border-r border-slate-200 flex flex-col">
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-xs font-mono uppercase tracking-wider text-slate-400">Projetos</span>
            <button
              onClick={() => setProjectModal({ mode: "add", data: { name: "", color: PROJECT_COLORS[0], parentId: null } })}
              className="text-slate-400 hover:text-teal-600 transition-colors"
              title="Novo projeto"
            >
              <Plus size={18} />
            </button>
          </div>
          <div
            className="flex-1 overflow-y-auto px-2 pb-4"
            onDragOver={(e) => {
              // Permite soltar na área vazia da sidebar para mover para a raiz
              if (projects.length === 0 || e.target === e.currentTarget) {
                e.preventDefault();
              }
            }}
            onDrop={(e) => {
              if (projects.length === 0 || e.target === e.currentTarget) {
                const draggedId = e.dataTransfer.getData("text/project-id");
                if (draggedId) {
                  handleMoveProject(draggedId, null, "inside");
                }
              }
            }}
          >
            {childrenOf(null).map((p) => (
              <ProjectRow
                key={p.id} project={p} depth={0}
                childrenOf={childrenOf} expanded={expanded} toggleExpand={toggleExpand}
                selectedId={selectedId} onSelect={setSelectedId} progressFor={progressFor}
                onAddSub={(parent) => setProjectModal({ mode: "add", data: { name: "", color: PROJECT_COLORS[projects.length % PROJECT_COLORS.length], parentId: parent.id } })}
                onEdit={(pr) => setProjectModal({ mode: "edit", data: { ...pr } })}
                onDelete={deleteProject}
                onMoveProject={handleMoveProject}
              />
            ))}
            {projects.length === 0 && (
              <p className="px-2 py-6 text-sm text-slate-400 text-center">Nenhum projeto ainda.</p>
            )}
          </div>
          <button
            onClick={() => setProjectModal({ mode: "add", data: { name: "", color: PROJECT_COLORS[0], parentId: null } })}
            className="m-3 flex items-center justify-center gap-2 py-2 text-sm font-medium text-slate-600 border border-dashed border-slate-300 rounded-lg hover:border-teal-500 hover:text-teal-600 transition-colors"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              const draggedId = e.dataTransfer.getData("text/project-id");
              if (draggedId) {
                handleMoveProject(draggedId, null, "inside");
              }
            }}
          >
            <FolderPlus size={16} /> Novo projeto
          </button>
        </aside>

        {/* Conteúdo */}
        <main className="flex-1 min-w-0 flex flex-col">
          {!selected ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400 gap-3">
              <Folder size={40} strokeWidth={1.5} />
              <p>Selecione ou crie um projeto para começar.</p>
            </div>
          ) : (
            <>
              {/* Cabeçalho do projeto */}
              <div className="px-6 pt-5 pb-4 border-b border-slate-200 bg-white">
                <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-1">
                  {breadcrumb.map((b, i) => (
                    <span key={b.id} className="flex items-center gap-1.5">
                      {i > 0 && <ChevronRight size={12} />}
                      <button onClick={() => setSelectedId(b.id)} className={i === breadcrumb.length - 1 ? "text-slate-600 font-medium" : "hover:text-slate-600"}>{b.name}</button>
                    </span>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ background: selected.color }} />
                    <h1 className="text-xl font-semibold tracking-tight text-slate-900 truncate">{selected.name}</h1>
                    <ProgressPill {...progressFor(selected.id)} />
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-2 text-sm text-slate-500 cursor-pointer select-none">
                      <span
                        onClick={() => setIncludeSub((v) => !v)}
                        className={`w-4 h-4 rounded flex items-center justify-center border transition-colors ${includeSub ? "bg-teal-600 border-teal-600" : "border-slate-300"}`}
                      >
                        {includeSub && <Check size={12} className="text-white" />}
                      </span>
                      Incluir subprojetos
                    </label>
                    {view === "costs" ? (
                      <button
                        onClick={() => setCostModal({ mode: "add", data: { description: "", amount: "", category: "labor", date: today(), projectId: selected.id } })}
                        className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-white rounded-lg hover:opacity-90 transition-opacity"
                        style={{ background: "#0d9488" }}
                      >
                        <Plus size={16} /> Novo custo
                      </button>
                    ) : (
                      <button
                        onClick={() => setTaskModal({ mode: "add", data: { title: "", description: "", status: "todo", priority: "medium", projectId: selected.id } })}
                        className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-white rounded-lg hover:opacity-90 transition-opacity"
                        style={{ background: "#0d9488" }}
                      >
                        <Plus size={16} /> Nova tarefa
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Board / Lista */}
              <div className="flex-1 min-h-0 overflow-auto">
                {view === "kanban" && (
                  <KanbanBoard
                    tasks={scopedTasks} projects={projects} includeSub={includeSub}
                    onMove={setTaskStatus}
                    onOpen={(t) => setTaskModal({ mode: "edit", data: { ...t } })}
                    onDelete={deleteTask}
                    onQuickAdd={(status) => setTaskModal({ mode: "add", data: { title: "", description: "", status, priority: "medium", projectId: selected.id } })}
                  />
                )}
                {view === "list" && (
                  <TaskList
                    tasks={scopedTasks} projects={projects} includeSub={includeSub}
                    onStatus={setTaskStatus}
                    onOpen={(t) => setTaskModal({ mode: "edit", data: { ...t } })}
                    onDelete={deleteTask}
                  />
                )}
                {view === "costs" && (
                  <CostView
                    includeSub={includeSub} summary={costSummary} byCategory={costByCategory}
                    breakdown={costBreakdown} costs={scopedCosts} projects={projects}
                    onAdd={() => setCostModal({ mode: "add", data: { description: "", amount: "", category: "labor", date: today(), projectId: selected.id } })}
                    onOpen={(cc) => setCostModal({ mode: "edit", data: { ...cc } })}
                    onDelete={deleteCost}
                  />
                )}
              </div>
            </>
          )}
        </main>
      </div>

      {error && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-3 px-4 py-2.5 rounded-lg bg-rose-600 text-white text-sm shadow-lg">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="opacity-80 hover:opacity-100"><X size={16} /></button>
        </div>
      )}

      {projectModal && (
        <ProjectModal
          modal={projectModal} projects={projects} descendantIds={descendantIds}
          onClose={() => setProjectModal(null)} onSave={saveProject}
        />
      )}
      {taskModal && (
        <TaskModal
          modal={taskModal} projects={projects}
          onClose={() => setTaskModal(null)} onSave={saveTask} onDelete={(id) => { deleteTask(id); setTaskModal(null); }}
        />
      )}
      {costModal && (
        <CostModal
          modal={costModal} projects={projects}
          onClose={() => setCostModal(null)} onSave={saveCost} onDelete={(id) => { deleteCost(id); setCostModal(null); }}
        />
      )}
      {confirm && (
        <ConfirmModal message={confirm.message} onYes={confirm.onYes} onClose={() => setConfirm(null)} />
      )}
    </div>
  );
}

/* ---------- Topbar botão de visão ---------- */
function ViewBtn({ active, onClick, icon, label }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md transition-all ${active ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
    >
      {icon} {label}
    </button>
  );
}

/* ---------- Linha da árvore de projetos ---------- */
function ProjectRow({ project, depth, childrenOf, expanded, toggleExpand, selectedId, onSelect, progressFor, onAddSub, onEdit, onDelete, onMoveProject }) {
  const kids = childrenOf(project.id);
  const isOpen = expanded.has(project.id);
  const isSel = selectedId === project.id;
  const { done, total } = progressFor(project.id);

  // Estados locais para efeito de drop target
  const [dragOverPos, setDragOverPos] = useState(null); // 'before' | 'after' | 'inside' | null
  const containerRef = useRef(null);

  const handleDragStart = (e) => {
    e.dataTransfer.setData("text/project-id", project.id);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    if (!containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const relativeY = e.clientY - rect.top;
    
    // Divide o elemento em 3 zonas: topo (before), meio (inside), base (after)
    if (relativeY < rect.height * 0.3) {
      setDragOverPos("before");
    } else if (relativeY > rect.height * 0.7) {
      setDragOverPos("after");
    } else {
      setDragOverPos("inside");
    }
  };

  const handleDragLeave = () => {
    setDragOverPos(null);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const draggedId = e.dataTransfer.getData("text/project-id");
    if (draggedId && draggedId !== project.id && dragOverPos) {
      onMoveProject(draggedId, project.id, dragOverPos);
    }
    setDragOverPos(null);
  };

  // Define as bordas ou background com base no tipo de hover de arrasto
  let borderCls = "";
  if (dragOverPos === "before") borderCls = "border-t-2 border-teal-500";
  if (dragOverPos === "after") borderCls = "border-b-2 border-teal-500";
  const insideBg = dragOverPos === "inside" ? "bg-teal-50 border border-teal-300 border-dashed" : (isSel ? "bg-teal-50" : "hover:bg-slate-50");

  return (
    <div>
      <div
        ref={containerRef}
        draggable
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => onSelect(project.id)}
        className={`group flex items-center gap-1 pr-2 py-1.5 rounded-lg cursor-pointer transition-all ${insideBg} ${borderCls}`}
        style={{ paddingLeft: 8 + depth * 14 }}
      >
        <button
          onClick={(e) => { e.stopPropagation(); if (kids.length) toggleExpand(project.id); }}
          className={`w-4 h-4 flex items-center justify-center shrink-0 text-slate-400 ${kids.length ? "" : "opacity-0"}`}
        >
          <ChevronRight size={14} className={`transition-transform ${isOpen ? "rotate-90" : ""}`} />
        </button>
        {kids.length && isOpen ? (
          <FolderOpen size={15} className="shrink-0" style={{ color: project.color }} />
        ) : (
          <Folder size={15} className="shrink-0" style={{ color: project.color }} />
        )}
        <span className={`flex-1 truncate text-sm ${isSel ? "font-medium text-teal-900" : "text-slate-700"}`}>{project.name}</span>

        <span className="font-mono text-[10px] text-slate-400 group-hover:hidden">{total ? `${done}/${total}` : ""}</span>
        <div className="hidden group-hover:flex items-center gap-0.5">
          <IconBtn title="Subprojeto" onClick={(e) => { e.stopPropagation(); onAddSub(project); }}><Plus size={13} /></IconBtn>
          <IconBtn title="Editar" onClick={(e) => { e.stopPropagation(); onEdit(project); }}><Pencil size={12} /></IconBtn>
          <IconBtn title="Excluir" onClick={(e) => { e.stopPropagation(); onDelete(project.id); }}><Trash2 size={12} /></IconBtn>
        </div>
      </div>
      {isOpen && kids.map((k) => (
        <ProjectRow key={k.id} project={k} depth={depth + 1}
          childrenOf={childrenOf} expanded={expanded} toggleExpand={toggleExpand}
          selectedId={selectedId} onSelect={onSelect} progressFor={progressFor}
          onAddSub={onAddSub} onEdit={onEdit} onDelete={onDelete}
          onMoveProject={onMoveProject} />
      ))}
    </div>
  );
}

function IconBtn({ children, ...rest }) {
  return (
    <button {...rest} className="w-6 h-6 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-white transition-colors">
      {children}
    </button>
  );
}

/* ---------- Pílula de progresso ---------- */
function ProgressPill({ done, total }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="flex items-center gap-2 pl-3 pr-1 py-1 rounded-full bg-slate-100">
      <div className="w-20 h-1.5 rounded-full bg-slate-200 overflow-hidden">
        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: "#0d9488" }} />
      </div>
      <span className="font-mono text-xs text-slate-500">{done}/{total}</span>
    </div>
  );
}

/* ---------- Kanban ---------- */
function KanbanBoard({ tasks, projects, includeSub, onMove, onOpen, onDelete, onQuickAdd }) {
  const [over, setOver] = useState(null);
  const dragId = useRef(null);

  const drop = (statusKey) => {
    if (dragId.current) onMove(dragId.current, statusKey);
    dragId.current = null;
    setOver(null);
  };

  return (
    <div className="flex gap-4 p-6 h-full min-w-max">
      {STATUSES.map((s) => {
        const col = tasks.filter((t) => t.status === s.key);
        const isOver = over === s.key;
        return (
          <div
            key={s.key}
            onDragOver={(e) => { e.preventDefault(); setOver(s.key); }}
            onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(null); }}
            onDrop={() => drop(s.key)}
            className={`w-72 shrink-0 flex flex-col rounded-xl transition-colors ${isOver ? `${s.soft} ring-2 ${s.ring}` : "bg-slate-100/60"}`}
          >
            <div className="flex items-center gap-2 px-3 py-2.5">
              <span className={`w-2 h-2 rounded-full ${s.dot}`} />
              <span className="text-sm font-medium text-slate-700">{s.label}</span>
              <span className="font-mono text-xs text-slate-400">{col.length}</span>
              <button onClick={() => onQuickAdd(s.key)} className="ml-auto text-slate-400 hover:text-slate-700"><Plus size={16} /></button>
            </div>
            <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-2">
              {col.map((t) => (
                <TaskCard key={t.id} task={t} project={projects.find((p) => p.id === t.projectId)} showProject={includeSub}
                  onOpen={onOpen} onDelete={onDelete}
                  onDragStart={() => (dragId.current = t.id)} onDragEnd={() => { dragId.current = null; setOver(null); }} />
              ))}
              {col.length === 0 && (
                <div className="text-center text-xs text-slate-300 py-6 border border-dashed border-slate-200 rounded-lg">solte tarefas aqui</div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TaskCard({ task, project, showProject, onOpen, onDelete, onDragStart, onDragEnd }) {
  const pr = PRIORITY_MAP[task.priority];
  return (
    <div
      draggable onDragStart={onDragStart} onDragEnd={onDragEnd}
      onClick={() => onOpen(task)}
      className="group bg-white rounded-lg border border-slate-200 p-3 shadow-sm hover:shadow-md hover:border-slate-300 cursor-pointer transition-all"
    >
      <div className="flex items-start gap-2">
        <GripVertical size={14} className="text-slate-300 mt-0.5 shrink-0 opacity-0 group-hover:opacity-100 cursor-grab" />
        <div className="flex-1 min-w-0">
          <p className="text-sm text-slate-800 leading-snug">{task.title}</p>
          {task.description && <p className="text-xs text-slate-400 mt-1 line-clamp-2">{task.description}</p>}
        </div>
        <button onClick={(e) => { e.stopPropagation(); onDelete(task.id); }} className="opacity-0 group-hover:opacity-100 text-slate-300 hover:text-rose-500 shrink-0"><Trash2 size={13} /></button>
      </div>
      <div className="flex items-center gap-2 mt-2.5">
        <span className={`flex items-center gap-1 text-[11px] ${pr.text}`}><span className={`w-1.5 h-1.5 rounded-full ${pr.dot}`} />{pr.label}</span>
        {showProject && project && (
          <span className="flex items-center gap-1 text-[11px] text-slate-400 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: project.color }} />
            <span className="truncate">{project.name}</span>
          </span>
        )}
        <span className="ml-auto font-mono text-[10px] text-slate-300">#{shortId(task.id)}</span>
      </div>
    </div>
  );
}

/* ---------- Lista ---------- */
function TaskList({ tasks, projects, includeSub, onStatus, onOpen, onDelete }) {
  const ordered = [...tasks].sort((a, b) => STATUSES.findIndex((s) => s.key === a.status) - STATUSES.findIndex((s) => s.key === b.status));
  if (tasks.length === 0) {
    return <div className="flex items-center justify-center h-full text-slate-400 text-sm">Nenhuma tarefa por aqui ainda.</div>;
  }
  return (
    <div className="p-6">
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="grid items-center gap-3 px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-[11px] font-mono uppercase tracking-wider text-slate-400"
          style={{ gridTemplateColumns: includeSub ? "1fr 150px 110px 150px 40px" : "1fr 110px 150px 40px" }}>
          <span>Tarefa</span>
          {includeSub && <span>Projeto</span>}
          <span>Prioridade</span>
          <span>Status</span>
          <span></span>
        </div>
        {ordered.map((t) => {
          const pr = PRIORITY_MAP[t.priority];
          const proj = projects.find((p) => p.id === t.projectId);
          return (
            <div key={t.id} className="grid items-center gap-3 px-4 py-3 border-b border-slate-100 last:border-0 hover:bg-slate-50/60 transition-colors"
              style={{ gridTemplateColumns: includeSub ? "1fr 150px 110px 150px 40px" : "1fr 110px 150px 40px" }}>
              <div className="min-w-0 cursor-pointer" onClick={() => onOpen(t)}>
                <p className="text-sm text-slate-800 truncate">{t.title}</p>
                {t.description && <p className="text-xs text-slate-400 truncate">{t.description}</p>}
              </div>
              {includeSub && (
                <span className="flex items-center gap-1.5 text-xs text-slate-500 min-w-0">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ background: proj?.color }} />
                  <span className="truncate">{proj?.name}</span>
                </span>
              )}
              <span className={`flex items-center gap-1.5 text-xs ${pr.text}`}><span className={`w-2 h-2 rounded-full ${pr.dot}`} />{pr.label}</span>
              <StatusSelect value={t.status} onChange={(v) => onStatus(t.id, v)} />
              <button onClick={() => onDelete(t.id)} className="text-slate-300 hover:text-rose-500 justify-self-center"><Trash2 size={14} /></button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StatusSelect({ value, onChange }) {
  const s = STATUS_MAP[value];
  return (
    <div className={`inline-flex items-center gap-1.5 pl-2 pr-1 py-1 rounded-md text-xs font-medium ${s.text} bg-white border border-slate-200`}>
      <span className={`w-2 h-2 rounded-full ${s.dot}`} />
      <select value={value} onChange={(e) => onChange(e.target.value)} className="bg-transparent outline-none cursor-pointer -ml-0.5 pr-1">
        {STATUSES.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
      </select>
    </div>
  );
}

/* ---------- Modais ---------- */
function ModalShell({ title, children, onClose, width = 440 }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/30 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl w-full" style={{ maxWidth: width }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="font-semibold text-slate-900">{title}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700"><X size={18} /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

const Label = ({ children }) => <label className="block text-xs font-medium text-slate-500 mb-1.5">{children}</label>;
const inputCls = "w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500";

function ProjectModal({ modal, projects, descendantIds, onClose, onSave }) {
  const [form, setForm] = useState(modal.data);
  const editing = modal.mode === "edit";
  // opções de pai: não pode ser ele mesmo nem descendente
  const invalid = editing ? descendantIds(form.id) : new Set();
  const parentOptions = projects.filter((p) => !invalid.has(p.id));

  return (
    <ModalShell title={editing ? "Editar projeto" : "Novo projeto"} onClose={onClose}>
      <div className="space-y-4">
        <div>
          <Label>Nome</Label>
          <input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
            onKeyDown={(e) => { if (e.key === "Enter" && form.name.trim()) onSave(form); }}
            placeholder="Ex.: Lançamento do site" className={inputCls} />
        </div>
        <div>
          <Label>Projeto pai (opcional)</Label>
          <select value={form.parentId || ""} onChange={(e) => setForm({ ...form, parentId: e.target.value || null })} className={inputCls}>
            <option value="">— Nenhum (projeto principal)</option>
            {parentOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div>
          <Label>Orçamento planejado (R$)</Label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">R$</span>
            <input type="number" min="0" step="100" value={form.budget ?? ""}
              onChange={(e) => setForm({ ...form, budget: e.target.value })}
              placeholder="0,00" className={`${inputCls} pl-9`} />
          </div>
          <p className="text-xs text-slate-400 mt-1">Deixe em branco se este projeto não tem orçamento próprio.</p>
        </div>
        <div>
          <Label>Cor</Label>
          <div className="flex flex-wrap gap-2">
            {PROJECT_COLORS.map((c) => (
              <button key={c} onClick={() => setForm({ ...form, color: c })}
                className={`w-7 h-7 rounded-full transition-transform ${form.color === c ? "ring-2 ring-offset-2 ring-slate-400 scale-110" : "hover:scale-110"}`}
                style={{ background: c }} />
            ))}
          </div>
        </div>
      </div>
      <div className="flex justify-end gap-2 mt-6">
        <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">Cancelar</button>
        <button onClick={() => form.name.trim() && onSave(form)} disabled={!form.name.trim()}
          className="px-4 py-2 text-sm font-medium text-white rounded-lg disabled:opacity-40" style={{ background: "#0d9488" }}>
          {editing ? "Salvar" : "Criar projeto"}
        </button>
      </div>
    </ModalShell>
  );
}

function TaskModal({ modal, projects, onClose, onSave, onDelete }) {
  const [form, setForm] = useState(modal.data);
  const editing = modal.mode === "edit";
  return (
    <ModalShell title={editing ? "Editar tarefa" : "Nova tarefa"} onClose={onClose} width={480}>
      <div className="space-y-4">
        <div>
          <Label>Título</Label>
          <input autoFocus value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
            onKeyDown={(e) => { if (e.key === "Enter" && form.title.trim()) onSave(form); }}
            placeholder="O que precisa ser feito?" className={inputCls} />
        </div>
        <div>
          <Label>Descrição</Label>
          <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
            rows={3} placeholder="Detalhes, critérios de aceite…" className={`${inputCls} resize-none`} />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <Label>Projeto</Label>
            <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} className={inputCls}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <Label>Status</Label>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={inputCls}>
              {STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </div>
          <div>
            <Label>Prioridade</Label>
            <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className={inputCls}>
              {PRIORITIES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between mt-6">
        {editing ? (
          <button onClick={() => onDelete(form.id)} className="flex items-center gap-1.5 px-3 py-2 text-sm text-rose-600 hover:bg-rose-50 rounded-lg">
            <Trash2 size={15} /> Excluir
          </button>
        ) : <span />}
        <div className="flex gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">Cancelar</button>
          <button onClick={() => form.title.trim() && onSave(form)} disabled={!form.title.trim()}
            className="px-4 py-2 text-sm font-medium text-white rounded-lg disabled:opacity-40" style={{ background: "#0d9488" }}>
            {editing ? "Salvar" : "Adicionar"}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

/* ---------- Custos ---------- */
function CostCard({ title, right, children }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
        <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
        {right}
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}

function StatChip({ icon, label, value, tone = "slate" }) {
  const toneCls = { slate: "text-slate-700", emerald: "text-emerald-600", rose: "text-rose-600" }[tone];
  return (
    <div className="flex flex-col items-end px-4 py-2 rounded-lg bg-slate-50 min-w-max">
      <span className="flex items-center gap-1 text-[11px] font-mono uppercase tracking-wider text-slate-400">{icon}{label}</span>
      <span className={`text-lg font-semibold ${toneCls}`}>{value}</span>
    </div>
  );
}

function CostView({ includeSub, summary, byCategory, breakdown, costs, projects, onAdd, onOpen, onDelete }) {
  const { budget, realized } = summary;
  const balance = budget - realized;
  const pct = budget > 0 ? realized / budget : 0;
  const over = budget > 0 && realized > budget;
  const showBreakdown = breakdown.length > 0 && (includeSub || breakdown.length > 1);

  if (costs.length === 0 && budget === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-3">
        <CircleDollarSign size={40} strokeWidth={1.5} />
        <p>Nenhum custo ou orçamento neste projeto ainda.</p>
        <button onClick={onAdd} className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-white rounded-lg" style={{ background: "#0d9488" }}>
          <Plus size={16} /> Lançar primeiro custo
        </button>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-5">
      <div>
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${includeSub ? "bg-teal-50 text-teal-700" : "bg-slate-100 text-slate-500"}`}>
          <Layers size={12} />
          {includeSub ? "Consolidado — inclui subprojetos" : "Somente este projeto"}
        </span>
      </div>

      {/* Painel orçamento x realizado */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-slate-400 mb-1">Custo realizado</p>
            <p className="text-3xl font-semibold text-slate-900 tracking-tight">{brl(realized)}</p>
            <p className="text-sm text-slate-500 mt-0.5">{budget > 0 ? `de ${brl(budget)} orçado` : "sem orçamento definido"}</p>
          </div>
          <div className="flex gap-2.5">
            <StatChip icon={<Wallet size={12} />} label="Orçamento" value={budget > 0 ? brl(budget) : "—"} />
            <StatChip
              icon={balance >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
              label="Saldo" value={budget > 0 ? brl(balance) : "—"}
              tone={budget === 0 ? "slate" : balance >= 0 ? "emerald" : "rose"}
            />
          </div>
        </div>
        {budget > 0 && (
          <div className="mt-4">
            <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, pct * 100)}%`, background: over ? "#e11d48" : "#0d9488" }} />
            </div>
            <div className="flex justify-between mt-1.5 text-xs">
              <span className={over ? "text-rose-600 font-medium" : "text-slate-500"}>{Math.round(pct * 100)}% utilizado</span>
              <span className={balance >= 0 ? "text-emerald-600" : "text-rose-600 font-medium"}>
                {balance >= 0 ? `${brl(balance)} disponível` : `${brl(-balance)} acima do orçamento`}
              </span>
            </div>
          </div>
        )}
      </div>

      <div className={`grid gap-5 ${showBreakdown ? "lg:grid-cols-2" : "grid-cols-1"}`}>
        {/* Por categoria */}
        <CostCard title="Por categoria">
          {byCategory.length === 0 ? (
            <p className="text-sm text-slate-400 py-2">Nenhum custo lançado.</p>
          ) : (
            <div className="space-y-3">
              {byCategory.map((cat) => {
                const share = realized > 0 ? cat.total / realized : 0;
                return (
                  <div key={cat.key}>
                    <div className="flex items-center justify-between text-sm mb-1">
                      <span className="flex items-center gap-2 text-slate-600">
                        <span className="w-2.5 h-2.5 rounded-sm" style={{ background: cat.color }} />{cat.label}
                      </span>
                      <span className="text-slate-800 font-medium">{brl(cat.total)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${share * 100}%`, background: cat.color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CostCard>

        {/* Consolidado por subprojeto */}
        {showBreakdown && (
          <CostCard title="Consolidado por subprojeto">
            <div className="space-y-3">
              {breakdown.map((row) => {
                const rowPct = row.budget > 0 ? row.realized / row.budget : 0;
                const rowOver = row.budget > 0 && row.realized > row.budget;
                return (
                  <div key={row.id}>
                    <div className="flex items-center justify-between text-sm mb-1">
                      <span className="flex items-center gap-2 text-slate-600 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: row.color }} />
                        <span className="truncate">{row.name}</span>
                      </span>
                      <span className="text-slate-800 font-medium shrink-0 ml-2">
                        {brl(row.realized)}
                        {row.budget > 0 && <span className="text-slate-400 font-normal"> / {brl(row.budget)}</span>}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${row.budget > 0 ? Math.min(100, rowPct * 100) : 100}%`, background: rowOver ? "#e11d48" : row.color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </CostCard>
        )}
      </div>

      {/* Lançamentos */}
      <CostCard title="Lançamentos" right={<span className="font-mono text-xs text-slate-400">{costs.length}</span>}>
        {costs.length === 0 ? (
          <p className="text-sm text-slate-400 py-2">Nenhum lançamento ainda.</p>
        ) : (
          <div className="-m-1">
            <div className="grid items-center gap-3 px-3 py-2 text-[11px] font-mono uppercase tracking-wider text-slate-400"
              style={{ gridTemplateColumns: includeSub ? "70px 1fr 130px 150px 110px 32px" : "70px 1fr 130px 110px 32px" }}>
              <span>Data</span><span>Descrição</span><span>Categoria</span>
              {includeSub && <span>Projeto</span>}
              <span className="text-right">Valor</span><span></span>
            </div>
            {costs.map((cc) => {
              const cat = CAT_MAP[cc.category] || CAT_MAP.other;
              const proj = projects.find((p) => p.id === cc.projectId);
              return (
                <div key={cc.id} className="grid items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-slate-50 transition-colors group"
                  style={{ gridTemplateColumns: includeSub ? "70px 1fr 130px 150px 110px 32px" : "70px 1fr 130px 110px 32px" }}>
                  <span className="flex items-center gap-1 text-xs text-slate-400 font-mono"><Calendar size={11} />{fmtDate(cc.date)}</span>
                  <button onClick={() => onOpen(cc)} className="text-sm text-slate-800 text-left truncate hover:text-teal-700">{cc.description || "—"}</button>
                  <span className="flex items-center gap-1.5 text-xs text-slate-500"><span className="w-2 h-2 rounded-sm" style={{ background: cat.color }} />{cat.label}</span>
                  {includeSub && (
                    <span className="flex items-center gap-1.5 text-xs text-slate-500 min-w-0">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: proj?.color }} /><span className="truncate">{proj?.name}</span>
                    </span>
                  )}
                  <span className="text-sm font-medium text-slate-800 text-right tabular-nums">{brl(cc.amount)}</span>
                  <button onClick={() => onDelete(cc.id)} className="text-slate-300 hover:text-rose-500 justify-self-center opacity-0 group-hover:opacity-100"><Trash2 size={13} /></button>
                </div>
              );
            })}
          </div>
        )}
      </CostCard>
    </div>
  );
}

function CostModal({ modal, projects, onClose, onSave, onDelete }) {
  const [form, setForm] = useState(modal.data);
  const editing = modal.mode === "edit";
  const valid = form.description.trim() && Number(form.amount) > 0;
  return (
    <ModalShell title={editing ? "Editar custo" : "Novo custo"} onClose={onClose} width={480}>
      <div className="space-y-4">
        <div>
          <Label>Descrição</Label>
          <input autoFocus value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
            onKeyDown={(e) => { if (e.key === "Enter" && valid) onSave(form); }}
            placeholder="Ex.: Licença de software, freelancer…" className={inputCls} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Valor (R$)</Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">R$</span>
              <input type="number" min="0" step="0.01" value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                onKeyDown={(e) => { if (e.key === "Enter" && valid) onSave(form); }}
                placeholder="0,00" className={`${inputCls} pl-9`} />
            </div>
          </div>
          <div>
            <Label>Data</Label>
            <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Categoria</Label>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls}>
              {COST_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <Label>Projeto</Label>
            <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} className={inputCls}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between mt-6">
        {editing ? (
          <button onClick={() => onDelete(form.id)} className="flex items-center gap-1.5 px-3 py-2 text-sm text-rose-600 hover:bg-rose-50 rounded-lg">
            <Trash2 size={15} /> Excluir
          </button>
        ) : <span />}
        <div className="flex gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">Cancelar</button>
          <button onClick={() => valid && onSave(form)} disabled={!valid}
            className="px-4 py-2 text-sm font-medium text-white rounded-lg disabled:opacity-40" style={{ background: "#0d9488" }}>
            {editing ? "Salvar" : "Lançar custo"}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

function ConfirmModal({ message, onYes, onClose }) {
  return (
    <ModalShell title="Confirmar exclusão" onClose={onClose}>
      <p className="text-sm text-slate-600 leading-relaxed">{message}</p>
      <div className="flex justify-end gap-2 mt-6">
        <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">Cancelar</button>
        <button onClick={onYes} className="px-4 py-2 text-sm font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg">Excluir</button>
      </div>
    </ModalShell>
  );
}
