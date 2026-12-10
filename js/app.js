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
    value = value.trim().replace(/^\.?\//, '');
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
      if (!form.elements.logoUrl.value.trim()) form.elements.logoUrl.value = 'logos/' + slug() + '.webp';
    } catch (e) {
      alert("Impossible de lire cette image.");
    }
    update();
  }

  // Sans image importée, on essaie de charger le logo en ligne pour le centre du QR code
  async function setLogoFromUrl(url) {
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
    logoFull = ''; logoSmall = ''; logoImg = null;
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

    const token = await encodeShop(data);
    if (id !== updateId) return; // une saisie plus récente est en cours

    const link = (base || 'shop.html') + '#' + token;
    const withLogo = $('logoInQr').checked && !!logoImg;
    const made = makeQr(link, withLogo);
    current.link = link;
    if (!made) {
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
      $('qrMeta').textContent = 'Lien : ' + link.length + ' caractères · QR ' + n + '×' + n + ' · correction ' + made.ecl +
        ' · impression : ' + current.minCm + ' cm minimum';
    }
    drawQr(canvas, 600);
    notice.innerHTML = msgs.join('');
    $('openLink').href = base ? link : '#';
  }

  let timer;
  form.addEventListener('input', e => {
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
    if (!current.qr) { alert('Le QR code n\'a pas pu être généré.'); return false; }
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

  // ---------- Boutiques enregistrées (localStorage) ----------
  function getSaved() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || []; } catch (e) { return []; }
  }
  function setSaved(list) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); return true; }
    catch (e) { alert('Espace de stockage du navigateur plein : supprimez des boutiques enregistrées.'); return false; }
  }
  function snapshot() {
    const f = form.elements, s = {};
    Array.from(f).forEach(el => { if (el.name && el.type !== 'file') s[el.name] = el.value; });
    s._embedLogo = $('embedLogo').checked;
    s._logoInQr = $('logoInQr').checked;
    s._qrColor = $('qrColor').value;
    if (logoFull) {
      // version 256px pour ne pas saturer le stockage
      s._logo = logoImg ? squareDataUrl(logoImg, 256, 'image/png') : logoFull;
      s._logoSmall = logoSmall;
    }
    return s;
  }
  async function restore(s) {
    const f = form.elements;
    Array.from(f).forEach(el => {
      if (el.name && el.type !== 'file' && el.name !== 'base') el.value = s[el.name] != null ? s[el.name] : (el.type === 'color' ? '#4f46e5' : '');
    });
    $('embedLogo').checked = !!s._embedLogo;
    $('logoInQr').checked = s._logoInQr !== false;
    $('qrColor').value = s._qrColor || '#000000';
    $('logoFile').value = '';
    logoFull = s._logo || ''; logoSmall = s._logoSmall || ''; logoImg = null;
    if (logoFull) logoImg = await loadImage(logoFull).catch(() => null);
    else if (s.logoUrl) logoImg = await loadImage(logoAbsolute(s.logoUrl), true).catch(() => null);
    update();
  }
  function renderSaved() {
    const list = getSaved();
    const ul = $('savedList');
    ul.innerHTML = list.length ? '' : '<li style="color:var(--muted)">Aucune boutique enregistrée.</li>';
    list.forEach((item, i) => {
      const li = document.createElement('li');
      li.innerHTML = '<span class="name">' + escapeHtml(item.n || 'Sans nom') + '</span>' +
        '<button type="button" class="btn small" data-load="' + i + '">Ouvrir</button>' +
        '<button type="button" class="btn small danger" data-del="' + i + '">Supprimer</button>';
      ul.appendChild(li);
    });
  }
  $('savedList').addEventListener('click', e => {
    const list = getSaved();
    const load = e.target.getAttribute('data-load');
    const del = e.target.getAttribute('data-del');
    if (load != null) restore(list[+load]);
    if (del != null && confirm('Supprimer « ' + (list[+del].n || 'Sans nom') + ' » ?')) {
      list.splice(+del, 1); setSaved(list); renderSaved();
    }
  });
  $('saveBtn').addEventListener('click', () => {
    const s = snapshot();
    if (!s.n) { alert('Donnez un nom à la boutique avant de l\'enregistrer.'); return; }
    const list = getSaved();
    const i = list.findIndex(x => x.n === s.n);
    if (i >= 0) list[i] = s; else list.push(s);
    if (setSaved(list)) {
      renderSaved();
      $('saveBtn').textContent = '✓ Enregistré';
      setTimeout(() => { $('saveBtn').textContent = '💾 Enregistrer cette boutique'; }, 1500);
    }
  });
  $('newBtn').addEventListener('click', () => restore({}));

  renderSaved();
  update();
})();
