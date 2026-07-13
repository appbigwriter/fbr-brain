import pg from 'pg';
import fs from 'fs';

const envLocal = fs.readFileSync('f:/Projetos/gestor-projetos/.env.local', 'utf8');
const getEnvVar = (name) => {
  const match = envLocal.match(new RegExp(`^${name}=(.*)$`, 'm'));
  return match ? match[1].trim() : null;
};

const connectionString = getEnvVar('DATABASE_URL');

const client = new pg.Client({ connectionString });
await client.connect();

const res = await client.query(`
  SELECT 
    tablename,
    rowsecurity
  FROM pg_tables 
  WHERE schemaname = 'public';
`);
console.log("TABLE RLS STATUS:");
console.table(res.rows);

const resPolicies = await client.query(`
  SELECT 
    schemaname,
    tablename,
    policyname,
    permissive,
    roles,
    cmd,
    qual,
    with_check
  FROM pg_policies;
`);
console.log("POLICIES:");
console.table(resPolicies.rows);

await client.end();
