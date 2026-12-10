# QR Boutique

Application web pour **générer des QR codes à imprimer** pour des boutiques.
Quand un client scanne le QR code, il arrive sur une page qui affiche :

- le **logo** et le nom de la boutique,
- le bouton **« Visiter la boutique en ligne »** (seulement si la boutique a un site),
- les **réseaux sociaux** : Instagram, Facebook, TikTok, WhatsApp, Snapchat, YouTube, X, Telegram, Pinterest, Threads,
- le téléphone et l'adresse (facultatifs, avec lien vers Google Maps).

## Deux modes de fonctionnement

| | **Mode base de données (Supabase)** — recommandé | **Mode autonome** |
|---|---|---|
| Activation | Remplir `js/config.js` | `js/config.js` vide |
| Lien du QR code | Court : `shop.html?id=k7m2pq9x` → QR simple (37×37), lisible même petit | Toutes les infos compressées dans le lien → QR plus dense |
| Modifier une boutique après impression | ✅ Oui, le QR code reste le même | ❌ Non, il faut réimprimer |
| Logo | Envoyé automatiquement dans Supabase Storage | À déposer à la main dans `logos/` |
| Compteur de scans, désactivation d'une page | ✅ | ❌ |
| Accès au générateur | Connexion par e-mail + mot de passe | Libre |

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` + `js/app.js` | Le générateur : connexion, formulaire, QR code, téléchargement PNG/SVG, impression |
| `shop.html` | La page que voient les clients après le scan |
| `js/config.js` | **Vos paramètres Supabase** (URL + clé publique) |
| `js/db.js` | Accès à Supabase (boutiques, logos, connexion) |
| `js/common.js` | Code partagé (réseaux sociaux, encodage du lien, rendu de la page) |
| `supabase/schema.sql` | Tables, règles de sécurité et stockage à créer dans Supabase |
| `logos/` | Logos des boutiques (mode autonome uniquement) |
| `vendor/` | Bibliothèques : QR code (Kazuhiko Arase, MIT), supabase-js (MIT) |
| `js/icons.js` | Icônes des réseaux sociaux ([Simple Icons](https://simpleicons.org), CC0) |

## Installer Supabase (≈ 10 minutes, offre gratuite)

1. Créez un compte et un projet sur [supabase.com](https://supabase.com).
2. **Créer les tables** : *SQL Editor → New query*, collez tout le contenu de `supabase/schema.sql`, cliquez **Run**.
   Cela crée la table `shops`, ses règles de sécurité, le compteur de scans et le stockage `logos`.
3. **Bloquer les inscriptions publiques** : *Authentication → Sign In / Providers* → désactivez
   **« Allow new users to sign up »**. Ainsi, seuls les comptes que vous créez peuvent se connecter.
4. **Créer votre compte** : *Authentication → Users → Add user → Create new user* (e-mail + mot de passe,
   cochez « Auto Confirm User »). Créez un compte par personne qui gère des boutiques :
   chacun ne voit et ne modifie que ses propres boutiques.
5. **Adresse du site** : *Authentication → URL Configuration* → mettez l'adresse du générateur
   (ex. `https://<utilisateur>.github.io/qr-link/`) dans *Site URL* (utile pour « Mot de passe oublié »).
6. **Relier l'application** : *Project Settings → API* (ou *Data API / API Keys*), copiez
   l'**URL du projet** et la clé **anon / publishable** dans `js/config.js` :

   ```js
   window.QR_CONFIG = {
     supabaseUrl: 'https://abcdefghijkl.supabase.co',
     supabaseAnonKey: 'eyJhbGciOi...',
   };
   ```

   Cette clé est prévue pour être publique : la sécurité vient des règles de `schema.sql`.
   **Ne mettez jamais la clé `service_role` / `secret` dans ce fichier.**

Sécurité mise en place par `schema.sql` :
- tout le monde peut **lire** une boutique active (c'est le but du QR code) ;
- seul le propriétaire connecté peut créer, modifier, désactiver ou supprimer ses boutiques ;
- le compteur de scans ne peut qu'augmenter de 1, via la fonction `record_scan` ;
- chaque utilisateur ne peut envoyer des logos que dans son propre dossier (2 Mo maximum, images uniquement).

## Mise en ligne (gratuit, GitHub Pages)

1. Sur GitHub : **Settings → Pages → Source : Deploy from a branch**, choisissez la branche et le dossier `/ (root)`.
2. Le site est publié à `https://<utilisateur>.github.io/qr-link/`.
3. Ouvrez le générateur à cette adresse : le lien de la page boutique est rempli automatiquement.

> ⚠️ Le QR code pointe vers l'adresse de `shop.html`. Créez les QR codes **depuis le site en ligne**
> (ou indiquez l'adresse dans « Réglages avancés »), sinon ils ne fonctionneront pas sur les téléphones.
> Si vous changez un jour d'adresse de site, les QR codes déjà imprimés ne fonctionneront plus.

## Utilisation

1. Connectez-vous (mode base de données).
2. **＋ Nouvelle boutique** : remplissez le nom, la description, la couleur, le lien de la boutique en ligne
   (s'il existe), les réseaux sociaux et éventuellement le téléphone et l'adresse.
3. Importez le logo : il s'affiche au centre du QR code et sur la page boutique.
4. Cliquez **💾 Enregistrer** : le QR code de la boutique apparaît.
5. Téléchargez-le (PNG ou SVG) ou cliquez **Imprimer** pour une planche d'étiquettes A4
   (taille et nombre d'exemplaires au choix).
6. Plus tard, ouvrez la boutique dans « Mes boutiques », modifiez-la et enregistrez : **les QR codes déjà imprimés
   affichent automatiquement les nouvelles informations**. Décochez « Page active » pour suspendre une page.
   Le nombre de scans est affiché dans la liste.

En mode autonome, le logo de la page boutique doit être déposé dans `logos/` (bouton « ⬇ Logo pour le site »)
et toute modification demande de réimprimer le QR code.

Testez toujours un QR code avec un téléphone avant d'en imprimer une grande quantité.

## Tester en local

```bash
python3 -m http.server 8000
```

Puis ouvrez http://localhost:8000.
