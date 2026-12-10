// Accès à Supabase (base de données + stockage des logos + connexion).
(function () {
  const cfg = window.QR_CONFIG || {};
  const enabled = !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase);
  const client = enabled ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey) : null;
  const COLUMNS = 'id,name,description,logo_url,shop_url,color,phone,address,socials,active,scan_count,updated_at';

  function check({ data, error }) {
    if (error) throw new Error(error.message || 'Erreur Supabase');
    return data;
  }

  // Ligne de la base → format court utilisé par renderShopCard (voir js/common.js)
  function rowToData(row) {
    const d = { n: row.name };
    if (row.description) d.d = row.description;
    if (row.logo_url) d.l = row.logo_url;
    if (row.shop_url) d.s = row.shop_url;
    if (row.color) d.c = row.color;
    if (row.phone) d.p = row.phone;
    if (row.address) d.a = row.address;
    if (row.socials && Object.keys(row.socials).length) d.r = row.socials;
    return d;
  }

  window.ShopDB = {
    enabled,
    client,
    rowToData,

    async getUser() {
      const { data } = await client.auth.getSession();
      return data.session ? data.session.user : null;
    },
    onAuthChange(cb) {
      client.auth.onAuthStateChange((_event, session) => cb(session ? session.user : null));
    },
    async signIn(email, password) {
      check(await client.auth.signInWithPassword({ email, password }));
    },
    async resetPassword(email) {
      check(await client.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] }));
    },
    async updatePassword(password) {
      check(await client.auth.updateUser({ password }));
    },
    async signOut() {
      await client.auth.signOut();
    },

    async list() {
      return check(await client.from('shops').select(COLUMNS).order('updated_at', { ascending: false }));
    },
    // Lecture publique (page boutique) : renvoie null si introuvable ou désactivée
    async get(id) {
      return check(await client.from('shops').select(COLUMNS).eq('id', id).maybeSingle());
    },
    async save(id, row) {
      const q = id
        ? client.from('shops').update(row).eq('id', id)
        : client.from('shops').insert(row);
      return check(await q.select(COLUMNS).single());
    },
    async remove(id) {
      check(await client.from('shops').delete().eq('id', id));
    },
    async recordScan(id) {
      try { await client.rpc('record_scan', { shop_id: id }); } catch (e) { /* sans importance */ }
    },

    // Envoie le logo dans le bucket "logos", dossier de l'utilisateur ; renvoie l'URL publique
    async uploadLogo(blob, userId) {
      const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
      const id = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2));
      const path = userId + '/' + id + '.' + ext;
      check(await client.storage.from('logos').upload(path, blob, { contentType: blob.type, cacheControl: '31536000' }));
      return client.storage.from('logos').getPublicUrl(path).data.publicUrl;
    },
    // Supprime un ancien logo s'il est dans notre bucket (sans erreur sinon)
    async removeLogo(url) {
      const marker = '/storage/v1/object/public/logos/';
      const i = (url || '').indexOf(marker);
      if (i < 0) return;
      try { await client.storage.from('logos').remove([decodeURIComponent(url.slice(i + marker.length))]); } catch (e) { /* ignore */ }
    },
  };
})();
