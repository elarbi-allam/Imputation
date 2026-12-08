# Imputation

Suivi du temps par ticket Jira, pour imputer ses journées sans erreur. PWA Next.js, hors ligne, sans compte : les données restent dans le navigateur.

## Fonctionnalités

- **Suivi** : démarrer, mettre en pause, changer d'activité, terminer la journée (arrêt automatique à 18h30 si oubli)
- **Recherche** : par clé, titre ou catégorie (`ticket`, `pause`, `prière`…), avec liste par catégorie
- **Journée** : timeline éditable, statut du jour (congé, maladie, férié, non travaillé), vider la journée
- **Imputer** : grille hebdomadaire arrondie, prête à recopier dans Jira
- **Stats et historique** : graphiques, calendrier mensuel, journal des actions
- **Sync** : export / import d'un fichier JSON entre ordinateur et téléphone

## Démarrer

```bash
npm install
npm run dev
```

Ouvrir http://localhost:3000.

## Déploiement

Projet Next.js standard, déployable tel quel sur Vercel. Aucune variable d'environnement n'est nécessaire.
