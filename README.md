# Strates

Jeu de démolition élémentaire dans le navigateur. Explorez les couches, combinez les effets et trouvez le cœur enfoui.

Les sources sont maintenues dans `apps/elemental` du workspace Games. Depuis sa racine, `pnpm publish:strates` synchronise ce dépôt. Les modifications directes des fichiers générés peuvent bloquer la synchronisation.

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

Le site statique est généré dans `dist/`.

## Déploiement sur GitHub Pages

Le jeu est disponible sur [pierrejacquet.github.io/strates/](https://pierrejacquet.github.io/strates/). Le dépôt du jeu est indépendant du site de CV.

Dans **Settings → Pages → Build and deployment**, la source doit être **GitHub Actions**. Le workflow [pages.yml](.github/workflows/pages.yml) se déclenche à chaque push sur `main`. Il peut aussi être lancé depuis **Actions → Deploy Strates to GitHub Pages → Run workflow**.

Le workflow installe les dépendances avec Node.js 24 et pnpm 11.25.0, vérifie TypeScript, lance les tests et construit `dist/`. Les tests sont actuellement informatifs et leurs échecs ne bloquent pas la publication. La vérification TypeScript et la compilation doivent réussir. Le dossier `dist/` est ensuite publié sur Pages.

Pour suivre une publication, consulter [les exécutions du workflow](https://github.com/pierrejacquet/strates/actions/workflows/pages.yml). Le dossier `dist/` est généré automatiquement et n’a pas à être versionné.
