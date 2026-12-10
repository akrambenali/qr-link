# QR Boutique

Application web pour **générer des QR codes à imprimer** pour des boutiques.
Quand un client scanne le QR code, il arrive sur une page qui affiche :

- le **logo** et le nom de la boutique,
- le bouton **« Visiter la boutique en ligne »** (seulement si la boutique a un site),
- les **réseaux sociaux** : Instagram, Facebook, TikTok, WhatsApp, Snapchat, YouTube, X, Telegram, Pinterest, Threads,
- le téléphone et l'adresse (facultatifs, avec lien vers Google Maps).

Aucun serveur ni base de données : toutes les informations de la boutique sont
compressées dans le lien du QR code. Le site est 100 % statique (HTML/CSS/JS).

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` + `js/app.js` | Le générateur : formulaire, QR code, téléchargement PNG/SVG, impression |
| `shop.html` | La page que voient les clients après le scan |
| `js/common.js` | Code partagé (réseaux sociaux, encodage du lien, rendu de la page) |
| `logos/` | Les logos des boutiques affichés sur la page |
| `vendor/qrcode.js` | Bibliothèque QR code (Kazuhiko Arase, licence MIT) |
| `js/icons.js` | Icônes des réseaux sociaux ([Simple Icons](https://simpleicons.org), CC0) |

## Mise en ligne (gratuit, GitHub Pages)

1. Sur GitHub : **Settings → Pages → Source : Deploy from a branch**, choisissez la branche et le dossier `/ (root)`.
2. Le site est publié à `https://<utilisateur>.github.io/qr-link/`.
3. Ouvrez le générateur à cette adresse : le lien de la page boutique est rempli automatiquement.

> ⚠️ Le QR code pointe vers l'adresse de `shop.html`. Créez les QR codes **depuis le site en ligne**
> (ou indiquez l'adresse dans « Réglages avancés »), sinon ils ne fonctionneront pas sur les téléphones.

## Utilisation

1. Remplissez le nom, la description, la couleur, le lien de la boutique en ligne (s'il existe) et les réseaux sociaux.
2. Importez le logo : il s'affiche au centre du QR code.
3. Pour qu'il apparaisse aussi sur la page boutique : cliquez **« ⬇ Logo pour le site »** et ajoutez le fichier
   dans le dossier `logos/` du dépôt (ou indiquez l'adresse d'une image déjà en ligne).
4. Téléchargez le QR code (PNG ou SVG) ou cliquez **Imprimer** pour une planche d'étiquettes A4
   (taille et nombre d'exemplaires au choix). La taille minimale conseillée est indiquée sous le QR code.
5. **Enregistrez** la boutique pour la retrouver plus tard (stockage dans le navigateur).

Testez toujours un QR code avec un téléphone avant d'en imprimer une grande quantité.

## Tester en local

```bash
python3 -m http.server 8000
```

Puis ouvrez http://localhost:8000.
