/* Générateur de QR codes pour boutiques */
(function () {
  const $ = id => document.getElementById(id);
  const form = $('form');
  const canvas = $('qrCanvas');
  const STORE_KEY = 'qrBoutique.shops';
  const BASE_KEY = 'qrBoutique.base';

  // Logo importé : version pleine (pour le centre du QR / impression) et version réduite (pour le lien)
  let logoFull = '';   // data URL ~512px
  let logoSmall = '';  // data URL ~64px compressée
  let logoImg = null;  // HTMLImageElement prêt à dessiner (ou null)
  let current = { link: '', qr: null, ecl: '' };

  // Mode base de données (Supabase) si js/config.js est rempli, sinon mode autonome (données dans le lien)
  const db = window.ShopDB && window.ShopDB.enabled ? window.ShopDB : null;
  let user = null;        // utilisateur connecté (mode base de données)
  let currentId = null;   // id de la boutique ouverte (mode base de données)
  let logoPending = false; // un logo importé doit être envoyé dans Supabase à l'enregistrement
  let dirty = false;      // modifications non enregistrées
  if (db) document.body.classList.add('db-mode');

  // ---------- Champs des réseaux sociaux ----------
  const grid = $('socialGrid');
  NETWORKS.forEach(net => {
    const wrap = document.createElement('label');
    wrap.className = 'social-input';
    wrap.title = net.label;
    wrap.innerHTML = '<span class="ico" style="background:' + net.color + '">' + iconSvg(net.key, net.fg) + '</span>' +
      '<input type="text" name="r_' + net.key + '" placeholder="' + escapeHtml(net.label + ' : ' + net.placeholder) + '">';
    grid.appendChild(wrap);
  });

  // ---------- Adresse de la page boutique ----------
  const baseInput = $('baseUrl');
  function defaultBase() {
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      return new URL('shop.html', location.href).href;
    }
    return '';
  }
  baseInput.value = localStorage.getItem(BASE_KEY) || defaultBase();
  baseInput.addEventListener('change', () => localStorage.setItem(BASE_KEY, baseInput.value.trim()));

  // ---------- Lecture du formulaire ----------
  function readForm() {
    const f = form.elements;
    const data = {};
    const v = name => (f[name].value || '').trim();
    if (v('n')) data.n = v('n');
    if (v('d')) data.d = v('d');
    if (logoSmall && $('embedLogo').checked) data.l = logoSmall;
    else if (v('logoUrl')) data.l = logoRef(v('logoUrl'));
    if (v('s')) data.s = v('s').replace(/^https:\/\//i, ''); // "https://" est rajouté à l'affichage
    if (v('c') && v('c').toLowerCase() !== '#4f46e5') data.c = v('c');
    if (v('p')) data.p = v('p');
    if (v('a')) data.a = v('a');
    const r = {};
    NETWORKS.forEach(net => { const x = v('r_' + net.key); if (x) r[net.key] = x; });
    if (Object.keys(r).length) data.r = r;
    return data;
  }

  // ---------- Gestion du logo ----------
  // Un chemin du type "logos/xxx.webp" est gardé tel quel (relatif à la page boutique) ; sinon on en fait une URL.
  function logoRef(value) {
    value = value.trim();
    if (/^(https?:|data:image\/)/i.test(value)) return value;
    value = value.replace(/^\.?\//, '');
    const isPath = /^[\w][\w\-./]*\.(png|jpe?g|webp|gif|svg)$/i.test(value) && !/^[\w-]+(\.[\w-]+)*\.[a-z]{2,}\//i.test(value);
    return isPath ? value : normalizeUrl(value);
  }
  function logoAbsolute(value) {
    const ref = logoRef(value);
    if (/^https?:/i.test(ref)) return ref;
    try { return new URL(ref, baseInput.value.trim() || location.href).href; } catch (e) { return ''; }
  }
  function slug() {
    return (form.elements.n.value || 'boutique').trim().toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'boutique';
  }
  function loadImage(src, crossOrigin) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (crossOrigin) img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  // Recadre en carré (centré) et redimensionne
  function squareDataUrl(img, size, type, quality, bg) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, size, size); }
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - s) / 2, sy = (img.naturalHeight - s) / 2;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, s, s, 0, 0, size, size);
    return c.toDataURL(type, quality);
  }

  function smallestLogo(img) {
    // On cherche la plus petite version lisible du logo (WebP si le navigateur sait l'encoder, sinon JPEG)
    let best = '';
    [[72, 0.6], [64, 0.5], [56, 0.45], [48, 0.4]].some(([size, q]) => {
      let url = squareDataUrl(img, size, 'image/webp', q, '#ffffff');
      if (!url.startsWith('data:image/webp')) url = squareDataUrl(img, size, 'image/jpeg', q, '#ffffff');
      best = url;
      return url.length < 1400;
    });
    return best;
  }

  async function setLogoFromFile(file) {
    if (!file) return;
    const src = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(file); });
    try {
      const img = await loadImage(src);
      logoFull = squareDataUrl(img, 512, 'image/png');
      logoSmall = smallestLogo(img);
      logoImg = await loadImage(logoFull);
      if (db) { logoPending = true; form.elements.logoUrl.value = ''; markDirty(); }
      else if (!form.elements.logoUrl.value.trim()) form.elements.logoUrl.value = 'logos/' + slug() + '.webp';
    } catch (e) {
      alert("Impossible de lire cette image.");
    }
    update();
  }

  // Sans image importée, on essaie de charger le logo en ligne pour le centre du QR code
  async function setLogoFromUrl(url) {
    if (db && url.trim()) { logoFull = ''; logoSmall = ''; logoPending = false; $('logoFile').value = ''; }
    if (logoFull) { update(); return; }
    logoImg = null;
    const abs = url.trim() ? logoAbsolute(url) : '';
    if (abs) {
      try { logoImg = await loadImage(abs, true); } catch (e) { logoImg = null; }
    }
    update();
  }

  $('logoFile').addEventListener('change', e => setLogoFromFile(e.target.files[0]));
  form.elements.logoUrl.addEventListener('change', e => setLogoFromUrl(e.target.value));
  $('logoDl').addEventListener('click', () => {
    if (!logoImg) { alert('Importez d\'abord une image de logo.'); return; }
    let url;
    try { url = squareDataUrl(logoImg, 256, 'image/webp', 0.85); } catch (e) { alert('Ce logo en ligne ne peut pas être téléchargé ici.'); return; }
    let name = form.elements.logoUrl.value.trim().split('/').pop() || (slug() + '.webp');
    if (!url.startsWith('data:image/webp')) { url = squareDataUrl(logoImg, 256, 'image/png'); name = name.replace(/\.\w+$/, '.png'); }
    download(url, name);
  });
  $('logoClear').addEventListener('click', () => {
    logoFull = ''; logoSmall = ''; logoImg = null; logoPending = false; markDirty();
    $('logoFile').value = ''; form.elements.logoUrl.value = '';
    update();
  });

  // ---------- QR code ----------
  // Avec le logo au centre il faut un niveau de correction élevé. Si le lien est trop long,
  // on baisse le niveau et on réduit (ou supprime) le logo central.
  const LOGO_RATIO = { H: 0.24, Q: 0.18, M: 0.11, L: 0 };

  function makeQr(text, withLogo) {
    const levels = withLogo ? ['H', 'Q', 'M', 'L'] : ['M', 'L'];
    for (const ecl of levels) {
      try {
        const qr = qrcode(0, ecl);
        qr.addData(text, 'Byte');
        qr.make();
        return { qr, ecl };
      } catch (e) { /* trop long pour ce niveau, on essaie le suivant */ }
    }
    return null;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Dessine le QR code dans un canvas de `px` pixels de côté
  function drawQr(target, px) {
    const ctx = target.getContext('2d');
    target.width = target.height = px;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, px, px);
    if (!current.qr) return;
    const qr = current.qr;
    const n = qr.getModuleCount();
    const margin = 4; // zone de silence obligatoire
    const cell = px / (n + margin * 2);
    ctx.fillStyle = $('qrColor').value || '#000';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) {
          ctx.fillRect(Math.floor((c + margin) * cell), Math.floor((r + margin) * cell),
            Math.ceil(cell), Math.ceil(cell));
        }
      }
    }
    const ratio = current.logoRatio;
    if (ratio && logoImg) {
      const size = n * cell * ratio;
      const pad = cell * 0.8;
      const x = (px - size) / 2, y = (px - size) / 2;
      ctx.fillStyle = '#ffffff';
      roundRect(ctx, x - pad, y - pad, size + pad * 2, size + pad * 2, (size + pad * 2) * 0.18);
      ctx.fill();
      ctx.save();
      roundRect(ctx, x, y, size, size, size * 0.15);
      ctx.clip();
      try {
        const s = Math.min(logoImg.naturalWidth, logoImg.naturalHeight);
        ctx.drawImage(logoImg, (logoImg.naturalWidth - s) / 2, (logoImg.naturalHeight - s) / 2, s, s, x, y, size, size);
      } catch (e) { /* image non dessinable */ }
      ctx.restore();
    }
  }

  function qrDataUrl(px) {
    const c = document.createElement('canvas');
    drawQr(c, px);
    try { return c.toDataURL('image/png'); }
    catch (e) {
      // Logo distant sans autorisation CORS : on régénère sans logo
      const saved = logoImg; logoImg = null; drawQr(c, px); logoImg = saved;
      return c.toDataURL('image/png');
    }
  }

  function qrSvg() {
    const qr = current.qr;
    const n = qr.getModuleCount(), m = 4, size = n + m * 2;
    const color = $('qrColor').value || '#000';
    let path = '';
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++)
        if (qr.isDark(r, c)) path += 'M' + (c + m) + ' ' + (r + m) + 'h1v1h-1z';
    let logo = '';
    const ratio = current.logoRatio;
    const logoSrc = logoFull || (logoImg && logoImg.src);
    if (ratio && logoSrc) {
      const s = n * ratio, pad = 0.8, x = (size - s) / 2;
      logo = '<rect x="' + (x - pad) + '" y="' + (x - pad) + '" width="' + (s + 2 * pad) + '" height="' + (s + 2 * pad) +
        '" rx="' + ((s + 2 * pad) * 0.18) + '" fill="#fff"/>' +
        '<image href="' + escapeHtml(logoSrc) + '" x="' + x + '" y="' + x + '" width="' + s + '" height="' + s + '" preserveAspectRatio="xMidYMid slice"/>';
    }
    return '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size +
      '" width="1024" height="1024" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path fill="' + color + '" d="' + path + '"/>' + logo + '</svg>';
  }

  // ---------- Mise à jour générale ----------
  let updateId = 0;
  async function update() {
    const id = ++updateId;
    const data = readForm();
    const notice = $('qrNotice');
    const msgs = [];

    $('logoPreview').style.backgroundImage = logoFull ? 'url(' + logoFull + ')' : (logoImg ? 'url("' + logoImg.src + '")' : '');

    // Aperçu
    const previewData = Object.assign({}, data);
    if (logoFull) previewData.l = logoFull; // l'aperçu montre le logo importé
    else if (previewData.l && !/^(https?:|data:)/i.test(previewData.l)) previewData.l = logoAbsolute(previewData.l);
    $('preview').innerHTML = renderShopCard(previewData);

    const base = baseInput.value.trim();
    if (!base) {
      msgs.push('<div class="notice warn">Indiquez l\'<b>adresse de la page boutique</b> dans « Réglages avancés » (l\'adresse où est publié <code>shop.html</code>). Sans elle, le QR code ne peut pas fonctionner.</div>');
    }
    if (!data.n) msgs.push('<div class="notice warn">Saisissez au moins le nom de la boutique.</div>');

    let link;
    if (db) {
      // Lien court et définitif : les infos peuvent être modifiées après impression
      link = currentId ? (base || 'shop.html') + '?id=' + currentId : '';
    } else {
      const token = await encodeShop(data);
      if (id !== updateId) return; // une saisie plus récente est en cours
      link = (base || 'shop.html') + '#' + token;
    }

    const withLogo = $('logoInQr').checked && !!logoImg;
    const made = link ? makeQr(link, withLogo) : null;
    current.link = link;
    if (!link) {
      current.qr = null;
      msgs.push('<div class="notice warn">Cliquez sur <b>« 💾 Enregistrer »</b> pour créer la boutique et obtenir son QR code. Ce QR code ne changera plus : vous pourrez modifier les informations même après l\'impression.</div>');
      $('qrMeta').textContent = '';
    } else if (!made) {
      current.qr = null;
      msgs.push('<div class="notice err">Trop d\'informations pour un QR code. Décochez « Intégrer le logo importé directement dans le lien » ou raccourcissez la description.</div>');
    } else {
      current.qr = made.qr;
      current.ecl = made.ecl;
      current.logoRatio = withLogo ? LOGO_RATIO[made.ecl] : 0;
      if (withLogo && !current.logoRatio) {
        msgs.push('<div class="notice warn">Le lien est long : le logo a été retiré du centre du QR code pour qu\'il reste lisible.</div>');
      }
      const n = made.qr.getModuleCount();
      // Règle pratique : au moins ~0,5 mm par module pour une lecture fiable par téléphone
      current.minCm = Math.max(2, Math.ceil(n * 0.05));
      if (n > 101) {
        msgs.push('<div class="notice warn">QR code très dense (' + n + '×' + n + ').' + ($('embedLogo').checked ? ' Conseil : décochez « Intégrer le logo importé directement dans le lien ».' : ' Raccourcissez la description pour l\'alléger.') + '</div>');
      }
      if (parseFloat($('printSize').value) < current.minCm) {
        msgs.push('<div class="notice warn">La taille d\'impression choisie est trop petite : utilisez au moins ' + current.minCm + ' cm.</div>');
      }
      const col = $('qrColor').value;
      const lum = parseInt(col.slice(1, 3), 16) * 0.299 + parseInt(col.slice(3, 5), 16) * 0.587 + parseInt(col.slice(5, 7), 16) * 0.114;
      if (lum > 140) msgs.push('<div class="notice warn">La couleur du QR code est trop claire : certains téléphones ne pourront pas le lire.</div>');
      if (db && dirty) msgs.push('<div class="notice warn">Modifications non enregistrées : la page scannée affiche encore l\'ancienne version.</div>');
      $('qrMeta').textContent = 'Lien : ' + link.length + ' caractères · QR ' + n + '×' + n + ' · correction ' + made.ecl +
        ' · impression : ' + current.minCm + ' cm minimum';
    }
    drawQr(canvas, 600);
    notice.innerHTML = msgs.join('');
    $('openLink').href = base && link ? link : '#';
  }

  let timer;
  form.addEventListener('input', e => {
    if (e.target.id !== 'logoFile' && e.target.id !== 'baseUrl' && e.target.id !== 'qrColor' &&
        e.target.id !== 'logoInQr' && e.target.id !== 'embedLogo') markDirty();
    if (e.target.id === 'logoFile' || e.target.name === 'logoUrl') return;
    clearTimeout(timer); timer = setTimeout(update, 200);
  });
  form.addEventListener('change', e => {
    if (e.target.type === 'checkbox' || e.target.type === 'color' || e.target === baseInput) update();
  });

  $('printSize').addEventListener('change', update);

  // ---------- Téléchargements ----------
  function fileName(ext) { return 'qr-' + slug() + '.' + ext; }
  function download(href, name) {
    const a = document.createElement('a');
    a.href = href; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  }
  function ready() {
    if (!current.qr) { alert(db && !currentId ? 'Enregistrez d\'abord la boutique.' : 'Le QR code n\'a pas pu être généré.'); return false; }
    if (!baseInput.value.trim()) { alert('Renseignez d\'abord l\'adresse de la page boutique (Réglages avancés).'); return false; }
    return true;
  }
  $('dlPng').addEventListener('click', () => { if (ready()) download(qrDataUrl(1200), fileName('png')); });
  $('dlSvg').addEventListener('click', () => {
    if (!ready()) return;
    const url = URL.createObjectURL(new Blob([qrSvg()], { type: 'image/svg+xml' }));
    download(url, fileName('svg'));
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });
  $('copyLink').addEventListener('click', async () => {
    if (!ready()) return;
    try { await navigator.clipboard.writeText(current.link); $('copyLink').textContent = '✓ Copié'; }
    catch (e) { prompt('Copiez le lien :', current.link); }
    setTimeout(() => { $('copyLink').textContent = '🔗 Copier le lien'; }, 1500);
  });

  // ---------- Impression ----------
  $('printBtn').addEventListener('click', () => {
    if (!ready()) return;
    const cm = parseFloat($('printSize').value);
    const count = Math.max(1, Math.min(200, parseInt($('printCount').value, 10) || 1));
    const img = qrDataUrl(1200);
    const title = $('printTitle').checked ? escapeHtml(form.elements.n.value.trim()) : '';
    const text = escapeHtml($('printText').value.trim());
    const font = Math.max(8, cm * 2.6); // taille de police proportionnelle au QR (pt)
    let html = '';
    for (let i = 0; i < count; i++) {
      html += '<div class="print-card" style="width:' + Math.max(cm + 0.8, 5.5) + 'cm">' +
        (title ? '<p class="pc-title" style="font-size:' + font + 'pt">' + title + '</p>' : '') +
        '<img class="qr" src="' + img + '" style="width:' + cm + 'cm;height:' + cm + 'cm" alt="">' +
        (text ? '<p class="pc-sub" style="font-size:' + (font * 0.72) + 'pt">' + text + '</p>' : '') +
        '</div>';
    }
    const area = $('print-area');
    area.innerHTML = html;
    const first = area.querySelector('img');
    const go = () => setTimeout(() => window.print(), 50);
    if (first.complete) go(); else first.onload = go;
  });

  // ---------- Enregistrement : état ----------
  function markDirty() {
    dirty = true;
    const st = $('saveStatus');
    st.textContent = 'Modifications non enregistrées';
    st.className = 'save-status dirty';
  }
  function markSaved(text) {
    dirty = false;
    const st = $('saveStatus');
    st.textContent = text || '';
    st.className = 'save-status';
  }
  window.addEventListener('beforeunload', e => { if (dirty && db) { e.preventDefault(); e.returnValue = ''; } });

  // Remplit le formulaire à partir d'un instantané { nom_du_champ: valeur, _options… }
  async function restore(s) {
    const f = form.elements;
    Array.from(f).forEach(el => {
      if (el.name && el.type !== 'file' && el.name !== 'base') el.value = s[el.name] != null ? s[el.name] : (el.type === 'color' ? '#4f46e5' : '');
    });
    $('embedLogo').checked = !!s._embedLogo;
    $('logoInQr').checked = s._logoInQr !== false;
    $('qrColor').value = s._qrColor || '#000000';
    $('activeChk').checked = s._active !== false;
    $('logoFile').value = '';
    logoFull = s._logo || ''; logoSmall = s._logoSmall || ''; logoImg = null; logoPending = false;
    if (logoFull) logoImg = await loadImage(logoFull).catch(() => null);
    else if (s.logoUrl) logoImg = await loadImage(logoAbsolute(s.logoUrl), true).catch(() => null);
    markSaved();
    update();
  }

  // ---------- Mode autonome : boutiques dans le navigateur (localStorage) ----------
  const local = {
    get() { try { return JSON.parse(localStorage.getItem(STORE_KEY)) || []; } catch (e) { return []; } },
    set(list) {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); return true; }
      catch (e) { alert('Espace de stockage du navigateur plein : supprimez des boutiques enregistrées.'); return false; }
    },
    snapshot() {
      const f = form.elements, s = {};
      Array.from(f).forEach(el => { if (el.name && el.type !== 'file') s[el.name] = el.value; });
      s._embedLogo = $('embedLogo').checked;
      s._logoInQr = $('logoInQr').checked;
      s._qrColor = $('qrColor').value;
      if (logoFull) {
        s._logo = logoImg ? squareDataUrl(logoImg, 256, 'image/png') : logoFull; // 256px pour ne pas saturer le stockage
        s._logoSmall = logoSmall;
      }
      return s;
    },
  };

  // ---------- Mode base de données : boutiques dans Supabase ----------
  let dbShops = [];

  function rowToSnapshot(row) {
    const s = { n: row.name, d: row.description || '', logoUrl: row.logo_url || '', s: row.shop_url || '',
      c: row.color || '#4f46e5', p: row.phone || '', a: row.address || '', _active: row.active };
    NETWORKS.forEach(net => { s['r_' + net.key] = (row.socials || {})[net.key] || ''; });
    return s;
  }

  function formToRow() {
    const f = form.elements, v = name => (f[name].value || '').trim();
    const socials = {};
    NETWORKS.forEach(net => { const x = v('r_' + net.key); if (x) socials[net.key] = x; });
    const logo = v('logoUrl');
    return {
      name: v('n'),
      description: v('d') || null,
      logo_url: logo ? logoAbsolute(logo) : null,
      shop_url: v('s') || null,
      color: /^#[0-9a-f]{6}$/i.test(v('c')) ? v('c') : '#4f46e5',
      phone: v('p') || null,
      address: v('a') || null,
      socials,
      active: $('activeChk').checked,
    };
  }

  function canvasBlob(img, size) {
    return new Promise(res => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const s = Math.min(img.naturalWidth, img.naturalHeight);
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
      c.toBlob(b => b && b.type === 'image/webp' ? res(b) : c.toBlob(res, 'image/png'), 'image/webp', 0.88);
    });
  }

  async function dbRefresh() {
    try { dbShops = await db.list(); }
    catch (e) { alert('Impossible de charger les boutiques : ' + e.message); dbShops = []; }
    renderSaved();
  }

  async function dbOpen(id) {
    if (dirty && !confirm('Abandonner les modifications non enregistrées ?')) return;
    const row = dbShops.find(r => r.id === id);
    if (!row) return;
    currentId = row.id;
    await restore(rowToSnapshot(row));
    markSaved(savedText(row));
    renderSaved();
  }

  function savedText(row) {
    return 'Enregistré · ' + row.scan_count + ' scan' + (row.scan_count > 1 ? 's' : '');
  }

  async function dbSave() {
    const row = formToRow();
    if (!row.name) { alert('Donnez un nom à la boutique avant de l\'enregistrer.'); return; }
    const btn = $('saveBtn');
    btn.disabled = true; btn.textContent = 'Enregistrement…';
    try {
      const previous = dbShops.find(r => r.id === currentId);
      if (logoPending && logoImg) {
        row.logo_url = await db.uploadLogo(await canvasBlob(logoImg, 512), user.id);
      }
      const saved = await db.save(currentId, row);
      // L'ancien logo n'est plus utilisé : on le supprime du stockage
      if (previous && previous.logo_url && previous.logo_url !== saved.logo_url) db.removeLogo(previous.logo_url);
      logoPending = false;
      currentId = saved.id;
      form.elements.logoUrl.value = saved.logo_url || '';
      await dbRefresh();
      markSaved(savedText(saved));
      update();
    } catch (e) {
      alert('Échec de l\'enregistrement : ' + e.message);
    } finally {
      btn.disabled = false; btn.textContent = '💾 Enregistrer';
    }
  }

  async function dbDelete(id) {
    const row = dbShops.find(r => r.id === id);
    if (!row || !confirm('Supprimer définitivement « ' + row.name + ' » ?\nSes QR codes déjà imprimés ne fonctionneront plus.')) return;
    try {
      await db.remove(id);
      if (row.logo_url) db.removeLogo(row.logo_url);
      if (currentId === id) { currentId = null; await restore({}); }
      await dbRefresh();
    } catch (e) { alert('Suppression impossible : ' + e.message); }
  }

  // ---------- Liste des boutiques (les deux modes) ----------
  function renderSaved() {
    const ul = $('savedList');
    const items = db
      ? dbShops.map(r => ({ key: r.id, name: r.name, off: !r.active, meta: r.scan_count + ' scan' + (r.scan_count > 1 ? 's' : '') + ' · ' + r.id }))
      : local.get().map((x, i) => ({ key: String(i), name: x.n }));
    ul.innerHTML = items.length ? '' : '<li style="color:var(--muted)">Aucune boutique enregistrée.</li>';
    items.forEach(item => {
      const li = document.createElement('li');
      if (db && item.key === currentId) li.className = 'selected';
      li.innerHTML = '<span class="name">' + escapeHtml(item.name || 'Sans nom') +
        (item.off ? '<span class="badge-off">désactivée</span>' : '') +
        (item.meta ? '<span class="meta">' + escapeHtml(item.meta) + '</span>' : '') + '</span>' +
        '<button type="button" class="btn small" data-load="' + escapeHtml(item.key) + '">Ouvrir</button>' +
        '<button type="button" class="btn small danger" data-del="' + escapeHtml(item.key) + '">Supprimer</button>';
      ul.appendChild(li);
    });
  }

  $('savedList').addEventListener('click', e => {
    const load = e.target.getAttribute('data-load');
    const del = e.target.getAttribute('data-del');
    if (db) {
      if (load != null) dbOpen(load);
      if (del != null) dbDelete(del);
      return;
    }
    const list = local.get();
    if (load != null) restore(list[+load]);
    if (del != null && confirm('Supprimer « ' + (list[+del].n || 'Sans nom') + ' » ?')) {
      list.splice(+del, 1); local.set(list); renderSaved();
    }
  });

  $('saveBtn').addEventListener('click', () => {
    if (db) return dbSave();
    const s = local.snapshot();
    if (!s.n) { alert('Donnez un nom à la boutique avant de l\'enregistrer.'); return; }
    const list = local.get();
    const i = list.findIndex(x => x.n === s.n);
    if (i >= 0) list[i] = s; else list.push(s);
    if (local.set(list)) { renderSaved(); markSaved('✓ Enregistré dans ce navigateur'); }
  });

  $('newBtn').addEventListener('click', async () => {
    if (dirty && db && !confirm('Abandonner les modifications non enregistrées ?')) return;
    currentId = null;
    await restore({});
    renderSaved();
  });
  $('activeChk').addEventListener('change', markDirty);

  // ---------- Connexion (mode base de données) ----------
  function authMsg(html, kind) { $('authMsg').innerHTML = html ? '<div class="notice ' + (kind || 'err') + '">' + html + '</div>' : ''; }

  function showApp(u) {
    user = u;
    $('authPanel').hidden = !!u;
    $('appMain').hidden = !u;
    $('userBox').hidden = !u;
    $('userEmail').textContent = u ? u.email : '';
  }

  let recovering = false;
  async function initDb() {
    // Lien reçu par e-mail pour réinitialiser le mot de passe
    recovering = /type=recovery/.test(location.hash);
    function apply(u) {
      const changed = (u && u.id) !== (user && user.id);
      showApp(u);
      if (u && changed) dbRefresh();
    }
    // (setTimeout : Supabase déconseille d'appeler l'API directement dans ce callback)
    db.onAuthChange(u => setTimeout(() => { if (!(recovering && u)) apply(u); }, 0));
    const u = await db.getUser();
    if (recovering && u) {
      showApp(null);
      $('loginForm').hidden = true; $('newPwdForm').hidden = false;
      authMsg('Choisissez un nouveau mot de passe.', 'ok');
      return;
    }
    apply(u);
  }

  $('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    authMsg('');
    $('loginBtn').disabled = true;
    try { await db.signIn($('loginEmail').value.trim(), $('loginPassword').value); }
    catch (err) { authMsg(/invalid/i.test(err.message) ? 'E-mail ou mot de passe incorrect.' : escapeHtml(err.message)); }
    finally { $('loginBtn').disabled = false; }
  });
  $('forgotBtn').addEventListener('click', async () => {
    const email = $('loginEmail').value.trim();
    if (!email) { authMsg('Saisissez d\'abord votre e-mail.'); return; }
    try { await db.resetPassword(email); authMsg('Un e-mail de réinitialisation a été envoyé à ' + escapeHtml(email) + '.', 'ok'); }
    catch (err) { authMsg(escapeHtml(err.message)); }
  });
  $('newPwdForm').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await db.updatePassword($('newPassword').value);
      history.replaceState(null, '', location.pathname + location.search);
      $('newPwdForm').hidden = true; $('loginForm').hidden = false;
      authMsg('');
      recovering = false;
      const u = await db.getUser(); showApp(u); if (u) dbRefresh();
    } catch (err) { authMsg(escapeHtml(err.message)); }
  });
  $('logoutBtn').addEventListener('click', async () => {
    if (dirty && !confirm('Abandonner les modifications non enregistrées ?')) return;
    await db.signOut();
    currentId = null; dbShops = []; await restore({}); showApp(null);
  });

  if (db) { $('appMain').hidden = true; initDb(); } else { renderSaved(); }
  update();
})();