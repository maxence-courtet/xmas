# Dîner de Noël chez Max : invitation perso + Secret Santa (GitLab Pages)

Chaque invité reçoit un lien perso. Le lien ouvre son invitation à son prénom, et à la fin une enveloppe avec la personne à qui il offre un cadeau.

## Contenu
- `public/index.html` : l'invitation (tout est dans ce fichier)
- `make_draw.mjs` : fait le tirage et génère les liens (Node 18+, aucune dépendance)
- `participants.example.csv` : modèle de liste (`name,email`, e-mail facultatif)
- `.gitlab-ci.yml` : publie `public/` avec GitLab Pages à chaque push sur la branche par défaut
- `.gitignore` : empêche de publier `participants.csv`, `links.csv` et `links.html`

## Mode d'emploi
1. Push le projet une première fois, puis récupère l'URL de la page dans GitLab (Deploy > Pages), par ex. `https://max.gitlab.io/xmas/`.
2. Mets tes invités dans `participants.csv` (une ligne `Prénom Nom,email` par personne). Deux personnes ne peuvent pas avoir le même nom.
3. Lance le tirage :
   `node make_draw.mjs participants.csv https://max.gitlab.io/xmas/`
4. Commit et push `public/draw.json`. GitLab Pages le publie en quelques minutes.
5. Ouvre `links.html` dans ton navigateur (double-clic). Pour chaque invité : bouton **E-mail** (message prérempli), **WhatsApp** (tu choisis le contact), ou **Copier le message / le lien**. Coche « Envoyé » au fur et à mesure.

Le lien ressemble à `https://max.gitlab.io/xmas/#K7QMX-2XPAB` : le code perso est dans le lien, l'invité n'a rien à taper. Sans lien valide, la page lui demande simplement d'ouvrir le lien que tu lui as envoyé. Son téléphone s'en souvient, il peut donc rouvrir la page plus tard même sans le lien.

Pour changer le texte du message envoyé, modifie `SUBJECT` et `message` en haut de `make_draw.mjs`. Pour la date ou le budget, modifie `CONFIG` dans `public/index.html`.

Si tu ajoutes ou retires quelqu'un, relance le script avec la liste complète : c'est un nouveau tirage, les anciens liens ne marchent plus, il faut renvoyer un lien à tout le monde.

## Pourquoi personne ne peut tricher
- `draw.json` ne contient aucun nom en clair. Chaque tirage est chiffré (AES-256-GCM) avec une clé dérivée du code perso (PBKDF2, 250 000 itérations, code de 10 caractères).
- Le code est après le `#` du lien : le navigateur ne l'envoie jamais au serveur, il n'apparaît donc pas dans les logs de GitLab Pages.
- Le script n'affiche jamais qui tire qui, et la page ne révèle que le tirage du code saisi.
- Limites : toi, tu as tous les liens dans `links.html`, donc tu pourrais voir les tirages (évite d'ouvrir les liens des autres). Un invité qui transfère son lien dévoile son destinataire.

## Tester en local
`python3 -m http.server -d public 8000` puis ouvre un des liens de `links.csv` en remplaçant le début par `http://localhost:8000/`.
