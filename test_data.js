import pg from 'pg';
import fs from 'fs';

// Read DATABASE_URL from .env.local manually
const envLocal = fs.readFileSync('f:/Projetos/gestor-projetos/.env.local', 'utf8');
const getEnvVar = (name) => {
  const match = envLocal.match(new RegExp(`^${name}=(.*)$`, 'm'));
  return match ? match[1].trim() : null;
};

const connectionString = getEnvVar('DATABASE_URL');
const client = new pg.Client({ connectionString });
await client.connect();

async function checkData() {
  const resUsers = await client.query("SELECT id, email FROM auth.users;");
  console.log("AUTH USERS:");
  console.table(resUsers.rows);
  
  const resProfiles = await client.query("SELECT id, email FROM public.profiles;");
  console.log("PUBLIC PROFILES:");
  console.table(resProfiles.rows);
  
  await client.end();
}

checkData();
