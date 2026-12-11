-- ─────────────────────────────────────────────────────────────
-- db/init.sql
-- Exécuté automatiquement par Docker au PREMIER démarrage de la base.
-- ─────────────────────────────────────────────────────────────

-- Active l'extension pgvector (le type "vector" servira pour le RAG à l'étape 6)
CREATE EXTENSION IF NOT EXISTS vector;

-- ─── Table des produits ──────────────────────────────────────
CREATE TABLE produits (
  id    SERIAL PRIMARY KEY,               -- identifiant auto-incrémenté (comme AUTO_INCREMENT en MySQL)
  nom   TEXT NOT NULL UNIQUE,             -- nom du produit, obligatoire et unique
  prix  NUMERIC(6, 2) NOT NULL CHECK (prix > 0)  -- prix exact en euros (jamais négatif)
);

-- ─── Table des variantes (taille + couleur + stock) ──────────
-- Un produit a plusieurs variantes : "Robe courte rouge M", "Robe courte noire S"...
CREATE TABLE variantes (
  id          SERIAL PRIMARY KEY,
  produit_id  INTEGER NOT NULL REFERENCES produits(id),  -- clé étrangère vers produits
  taille      TEXT NOT NULL,
  couleur     TEXT NOT NULL,
  stock       INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),  -- jamais de stock négatif
  UNIQUE (produit_id, taille, couleur)   -- pas deux fois la même variante
);

-- ─── Données : les produits ──────────────────────────────────
INSERT INTO produits (nom, prix) VALUES
  ('T-shirt basique', 15),
  ('Sweat à capuche', 35),
  ('Robe courte', 45),
  ('Robe longue', 60),
  ('Jean slim', 40);

-- ─── Données : quelques variantes avec leur stock ────────────
-- On retrouve l'id du produit grâce à son nom (sous-requête)
INSERT INTO variantes (produit_id, taille, couleur, stock) VALUES
  ((SELECT id FROM produits WHERE nom = 'T-shirt basique'), 'M', 'bleu', 4),
  ((SELECT id FROM produits WHERE nom = 'T-shirt basique'), 'M', 'noir', 0),
  ((SELECT id FROM produits WHERE nom = 'T-shirt basique'), 'L', 'blanc', 7),
  ((SELECT id FROM produits WHERE nom = 'Sweat à capuche'), 'L', 'noir', 2),
  ((SELECT id FROM produits WHERE nom = 'Sweat à capuche'), 'XL', 'gris', 5),
  ((SELECT id FROM produits WHERE nom = 'Robe courte'), 'M', 'rouge', 3),
  ((SELECT id FROM produits WHERE nom = 'Robe courte'), 'S', 'noir', 1),
  ((SELECT id FROM produits WHERE nom = 'Robe longue'), 'L', 'vert', 2),
  ((SELECT id FROM produits WHERE nom = 'Jean slim'), '38', 'bleu', 6);

-- ─── Compte LIMITÉ pour le chatbot (moindre privilège 🔒) ────
-- ⚠️ Ce mot de passe est écrit en clair : acceptable UNIQUEMENT en local pour apprendre.
-- En production, on le crée à part, avec un mot de passe fort et secret.
CREATE ROLE chatbot WITH LOGIN PASSWORD 'chatbot_mdp_local';

-- Le chatbot peut se connecter à la base et utiliser le schéma "public"...
GRANT CONNECT ON DATABASE moda TO chatbot;
GRANT USAGE ON SCHEMA public TO chatbot;

-- ...et seulement LIRE les produits et les variantes. Rien d'autre.
-- Il ne peut ni modifier, ni supprimer, ni créer de table.
GRANT SELECT ON produits, variantes TO chatbot;