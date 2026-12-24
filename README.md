# Strates

Jeu de démolition élémentaire dans le navigateur. Explorez les couches, combinez les effets et trouvez le cœur enfoui.

## Lancer le jeu

Avec Node.js 24 et pnpm 11.25.0

```sh
pnpm install
pnpm dev
```

Ouvrez l’adresse affichée par Vite. WebGL 2 est requis.

## Vérifier et construire

```sh
pnpm check
pnpm test
pnpm build
```

Le site statique est généré dans `dist/`. Le workflow GitHub Actions publie ce dossier sur GitHub Pages à chaque push sur `main`. Dans les paramètres Pages du dépôt, choisir **GitHub Actions** comme source.
