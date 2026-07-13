import { supabase } from "./supabase";

/* ---------- mapeamento banco (snake_case) <-> app (camelCase) ---------- */
const toProject = (r) => ({ id: r.id, name: r.name, parentId: r.parent_id, color: r.color, budget: r.budget == null ? null : Number(r.budget), position: Number(r.position) || 0, createdAt: r.created_at });
const toTask = (r) => ({ id: r.id, projectId: r.project_id, title: r.title, description: r.description || "", status: r.status, priority: r.priority, createdAt: r.created_at });
const toCost = (r) => ({ id: r.id, projectId: r.project_id, description: r.description || "", amount: Number(r.amount) || 0, category: r.category, date: r.date, createdAt: r.created_at });

const fromProject = (p) => ({ id: p.id, name: p.name, parent_id: p.parentId || null, color: p.color, budget: p.budget ?? null, position: p.position || 0, created_at: p.createdAt });
const fromTask = (t) => ({ id: t.id, project_id: t.projectId, title: t.title, description: t.description || "", status: t.status, priority: t.priority, created_at: t.createdAt });
const fromCost = (c) => ({ id: c.id, project_id: c.projectId, description: c.description || "", amount: c.amount, category: c.category, date: c.date, created_at: c.createdAt });

const check = (res) => { if (res.error) throw res.error; return res.data; };

/* ---------- leitura ---------- */
export async function fetchAll() {
  const [p, t, c, co, pc, te, tt, cl, tc] = await Promise.all([
    supabase.from("projects").select("*").order("position", { ascending: true }),
    supabase.from("tasks").select("*"),
    supabase.from("costs").select("*"),
    supabase.from("companies").select("*"),
    supabase.from("project_companies").select("*"),
    supabase.from("teams").select("*"),
    supabase.from("task_teams").select("*"),
    supabase.from("collaborators").select("*"),
    supabase.from("task_collaborators").select("*"),
  ]);
  return {
    projects: check(p).map(toProject),
    tasks: check(t).map(toTask),
    costs: check(c).map(toCost),
    companies: check(co),
    project_companies: check(pc),
    teams: check(te),
    task_teams: check(tt),
    collaborators: check(cl),
    task_collaborators: check(tc),
  };
}

/* ---------- escrita ---------- */
export const db = {
  insertProject: (p) => supabase.from("projects").insert(fromProject(p)).then(check),
  updateProject: (p) => supabase.from("projects").update({ name: p.name, parent_id: p.parentId || null, color: p.color, budget: p.budget ?? null, position: p.position || 0 }).eq("id", p.id).then(check),
  deleteProject: (id) => supabase.from("projects").delete().eq("id", id).then(check),

  insertTask: (t) => supabase.from("tasks").insert(fromTask(t)).then(check),
  updateTask: (t) => supabase.from("tasks").update({ project_id: t.projectId, title: t.title, description: t.description || "", status: t.status, priority: t.priority }).eq("id", t.id).then(check),
  patchTask: (id, fields) => supabase.from("tasks").update(fields).eq("id", id).then(check),
  deleteTask: (id) => supabase.from("tasks").delete().eq("id", id).then(check),

  insertCost: (c) => supabase.from("costs").insert(fromCost(c)).then(check),
  updateCost: (c) => supabase.from("costs").update({ project_id: c.projectId, description: c.description || "", amount: c.amount, category: c.category, date: c.date }).eq("id", c.id).then(check),
  deleteCost: (id) => supabase.from("costs").delete().eq("id", id).then(check),
};

/* ---------- realtime ---------- */
export function subscribeChanges(onChange) {
  const channel = supabase
    .channel("gestor-projetos-realtime")
    .on("postgres_changes", { event: "*", schema: "public", table: "projects" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "costs" }, onChange)
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}
