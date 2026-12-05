-- AlterTable : marque les vidéos tournées pour ARETE, par opposition à celles
-- trouvées en ligne. Défaut false : toutes les vidéos existantes sont réputées
-- en ligne tant qu'on ne les a pas marquées.
ALTER TABLE "Movement" ADD COLUMN "videoPerso" BOOLEAN NOT NULL DEFAULT false;
