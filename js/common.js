// Code partagé entre le générateur (index.html) et la page boutique (shop.html).

// Réseaux sociaux pris en charge.
// - url : construit le lien à partir d'un identifiant (si l'utilisateur ne colle pas une URL complète)
// - fg  : couleur du texte sur le bouton
window.NETWORKS = [
  { key: 'instagram', label: 'Instagram', color: '#E4405F', fg: '#fff', placeholder: '@maboutique',   url: h => 'https://instagram.com/' + h },
  { key: 'facebook',  label: 'Facebook',  color: '#0866FF', fg: '#fff', placeholder: 'maboutique',    url: h => 'https://facebook.com/' + h },
  { key: 'tiktok',    label: 'TikTok',    color: '#000000', fg: '#fff', placeholder: '@maboutique',   url: h => 'https://www.tiktok.com/@' + h },
  { key: 'whatsapp',  label: 'WhatsApp',  color: '#25D366', fg: '#fff', placeholder: '+213 555 12 34 56', url: h => 'https://wa.me/' + h.replace(/[^\d]/g, '') },
  { key: 'snapchat',  label: 'Snapchat',  color: '#FFFC00', fg: '#000', placeholder: 'maboutique',    url: h => 'https://www.snapchat.com/add/' + h },
  { key: 'youtube',   label: 'YouTube',   color: '#FF0000', fg: '#fff', placeholder: '@maboutique',   url: h => 'https://www.youtube.com/@' + h },
  { key: 'x',         label: 'X (Twitter)', color: '#000000', fg: '#fff', placeholder: '@maboutique', url: h => 'https://x.com/' + h },
  { key: 'telegram',  label: 'Telegram',  color: '#26A5E4', fg: '#fff', placeholder: 'maboutique',    url: h => 'https://t.me/' + h },
  { key: 'pinterest', label: 'Pinterest', color: '#BD081C', fg: '#fff', placeholder: 'maboutique',    url: h => 'https://pinterest.com/' + h },
  { key: 'threads',   label: 'Threads',   color: '#000000', fg: '#fff', placeholder: '@maboutique',   url: h => 'https://www.threads.net/@' + h },
];

// Transforme ce que l'utilisateur a saisi (URL complète ou identifiant) en lien cliquable.
window.socialHref = function (net, value) {
  value = (value || '').trim();
  if (/^https?:\/\//i.test(value)) return value;
  if (/^[\w.-]+\.[a-z]{2,}\//i.test(value)) return 'https://' + value; // ex. instagram.com/xxx
  return net.url(value.replace(/^@/, ''));
};

window.normalizeUrl = function (value) {
  value = (value || '').trim();
  if (!value) return '';
  return /^https?:\/\//i.test(value) ? value : 'https://' + value;
};

// --- Encodage des données de la boutique dans le lien (pas de serveur nécessaire) ---
// Format : "z" + base64url(deflate(JSON))   (ou "j" + base64url(JSON) si la compression n'est pas dispo)

function b64urlEncode(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function streamBytes(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

window.encodeShop = async function (data) {
  const json = new TextEncoder().encode(JSON.stringify(data));
  if (typeof CompressionStream !== 'undefined') {
    try {
      const z = await streamBytes(json, new CompressionStream('deflate-raw'));
      if (z.length < json.length) return 'z' + b64urlEncode(z);
    } catch (e) { /* on retombe sur le JSON brut */ }
  }
  return 'j' + b64urlEncode(json);
};

window.decodeShop = async function (token) {
  const kind = token[0];
  let bytes = b64urlDecode(token.slice(1));
  if (kind === 'z') bytes = await streamBytes(bytes, new DecompressionStream('deflate-raw'));
  else if (kind !== 'j') throw new Error('Format inconnu');
  return JSON.parse(new TextDecoder().decode(bytes));
};

window.escapeHtml = function (s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
};

window.iconSvg = function (key, fill) {
  const p = (window.ICON_PATHS || {})[key];
  if (!p) return '';
  return '<svg viewBox="0 0 24 24" aria-hidden="true" width="22" height="22"><path fill="' + (fill || 'currentColor') + '" d="' + p + '"/></svg>';
};

// Rend la carte de la boutique (utilisée par shop.html et par l'aperçu du générateur).
// Clés courtes pour garder le lien (et donc le QR code) le plus petit possible :
// n = nom, d = description, l = logo (URL ou data:), s = boutique en ligne, c = couleur,
// p = téléphone, a = adresse, r = { réseau: identifiant/URL }
window.renderShopCard = function (data) {
  const color = /^#[0-9a-f]{6}$/i.test(data.c || '') ? data.c : '#4f46e5';
  const parts = [];
  parts.push('<div class="shop-card" style="--brand:' + color + '">');
  parts.push('<div class="shop-banner"></div>');
  const initial = escapeHtml((data.n || '?').trim().charAt(0).toUpperCase());
  const initialDiv = '<div class="shop-logo shop-logo-initial">' + initial + '</div>';
  // Logo : URL complète, image intégrée (data:) ou chemin relatif vers le dossier du site (ex. logos/maboutique.webp)
  if (data.l && /^(https?:|data:image\/|[\w][\w\-./]*\.(png|jpe?g|webp|gif|svg)$)/i.test(data.l) && !/\.\./.test(data.l)) {
    parts.push('<img class="shop-logo" src="' + escapeHtml(data.l) + '" alt="Logo" ' +
      'onerror="this.nextElementSibling.hidden=false;this.remove()">' + initialDiv.replace('<div ', '<div hidden '));
  } else {
    parts.push(initialDiv);
  }
  parts.push('<h1 class="shop-name">' + escapeHtml(data.n || 'Ma boutique') + '</h1>');
  if (data.d) parts.push('<p class="shop-desc">' + escapeHtml(data.d) + '</p>');

  parts.push('<div class="shop-links">');
  if (data.s) {
    parts.push('<a class="btn-shop" href="' + escapeHtml(normalizeUrl(data.s)) + '" target="_blank" rel="noopener">🛍️ Visiter la boutique en ligne</a>');
  }
  const r = data.r || {};
  NETWORKS.forEach(net => {
    if (!r[net.key]) return;
    parts.push('<a class="btn-social" style="background:' + net.color + ';color:' + net.fg + '" href="' +
      escapeHtml(socialHref(net, r[net.key])) + '" target="_blank" rel="noopener">' +
      iconSvg(net.key, net.fg) + '<span>' + net.label + '</span></a>');
  });
  if (data.p) {
    parts.push('<a class="btn-contact" href="tel:' + escapeHtml(data.p.replace(/[^\d+]/g, '')) + '">📞 ' + escapeHtml(data.p) + '</a>');
  }
  if (data.a) {
    parts.push('<a class="btn-contact" href="https://www.google.com/maps/search/?api=1&query=' +
      encodeURIComponent(data.a) + '" target="_blank" rel="noopener">📍 ' + escapeHtml(data.a) + '</a>');
  }
  parts.push('</div></div>');
  return parts.join('');
};
