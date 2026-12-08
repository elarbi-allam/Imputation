# Imputation

Suivi du temps par ticket Jira, pour imputer ses journées sans erreur. PWA Next.js, hors ligne, sans compte : les données restent dans le navigateur.

## Fonctionnalités

- **Suivi** : démarrer, mettre en pause ou changer de ticket d'un tap (`PROJ-123 titre` + Entrée crée le ticket)
- **Journée** : timeline éditable (déplacer, combler les trous, découper)
- **Imputer** : grille hebdomadaire arrondie, prête à recopier dans Jira
- **Stats et historique** : graphiques, jours passés, journal des actions
- **Sync** : export / import d'un fichier JSON entre ordinateur et téléphone

## Démarrer

```bash
npm install
npm run dev
```

Ouvrir http://localhost:3000.

## Déploiement

Projet Next.js standard, déployable tel quel sur Vercel. Aucune variable d'environnement n'est nécessaire.
