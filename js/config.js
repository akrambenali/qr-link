// Configuration Supabase.
// Remplissez ces deux valeurs (Supabase → Project Settings → API) pour activer la base de données.
// La clé "anon / publishable" est faite pour être publique : la sécurité est assurée
// par les règles (RLS) de supabase/schema.sql. Ne mettez JAMAIS ici la clé "service_role" / "secret".
// Laissées vides, l'application fonctionne en mode autonome (données dans le lien du QR code).
window.QR_CONFIG = {
  supabaseUrl: '',      // ex. 'https://abcdefghijkl.supabase.co'
  supabaseAnonKey: '',  // ex. 'eyJhbGciOi...' ou 'sb_publishable_...'
};
