// Build pour Vercel (ou tout hébergeur statique) : copie le site dans dist/
// et, si les variables d'environnement SUPABASE_URL et SUPABASE_ANON_KEY sont définies,
// génère dist/js/config.js avec ces valeurs (sinon js/config.js est copié tel quel).
import { cpSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';

const out = 'dist';
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const item of ['index.html', 'shop.html', 'css', 'js', 'vendor', 'logos']) {
  if (existsSync(item)) cpSync(item, `${out}/${item}`, { recursive: true });
}

const url = (process.env.SUPABASE_URL || '').trim();
const key = (process.env.SUPABASE_ANON_KEY || '').trim();
if (url && key) {
  if (/service_role|sb_secret_/.test(key) || /"role"\s*:\s*"service_role"/.test(decodeJwt(key))) {
    console.error('ERREUR : SUPABASE_ANON_KEY contient la clé secrète (service_role). Utilisez la clé anon / publishable.');
    process.exit(1);
  }
  writeFileSync(`${out}/js/config.js`,
    '// Généré au déploiement depuis les variables d\'environnement\n' +
    'window.QR_CONFIG = ' + JSON.stringify({ supabaseUrl: url, supabaseAnonKey: key }, null, 2) + ';\n');
  console.log('Configuration Supabase générée depuis les variables d\'environnement :', url);
} else {
  console.log('SUPABASE_URL / SUPABASE_ANON_KEY absents : js/config.js utilisé tel quel.');
}
console.log('Site prêt dans', out + '/');

function decodeJwt(token) {
  try { return Buffer.from(token.split('.')[1] || '', 'base64url').toString(); } catch { return ''; }
}
