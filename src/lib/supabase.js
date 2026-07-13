import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  // Ajuda a diagnosticar deploy sem as variáveis definidas no build.
  console.error(
    "[Gestor de Projetos] VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY não definidas. " +
      "Configure o arquivo .env antes de rodar o build do Docker."
  );
}

export const supabase = createClient(url || "http://localhost", anonKey || "public-anon-key", {
  realtime: { params: { eventsPerSecond: 5 } },
});
