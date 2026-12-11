-- ─────────────────────────────────────────────────────────────
-- db/02-panier.sql
-- Ajoute la table du panier et donne au chatbot les droits MINIMUM.
-- ─────────────────────────────────────────────────────────────

-- Une ligne = un article ajouté dans le panier d'une cliente
CREATE TABLE panier_articles (
  id           SERIAL PRIMARY KEY,
  panier_id    UUID NOT NULL,                                   -- identifiant du panier (vient du cookie)
  variante_id  INTEGER NOT NULL REFERENCES variantes(id),       -- quelle variante (taille + couleur)
  quantite     INTEGER NOT NULL CHECK (quantite BETWEEN 1 AND 10), -- la base refuse 0, -3 ou 500
  ajoute_le    TIMESTAMPTZ NOT NULL DEFAULT now()               -- date et heure de l'ajout
);

-- Le chatbot peut LIRE et AJOUTER des lignes dans le panier...
GRANT SELECT, INSERT ON panier_articles TO chatbot;

-- ...et utiliser le compteur automatique de "id" (SERIAL crée une "séquence").
GRANT USAGE ON SEQUENCE panier_articles_id_seq TO chatbot;

-- Il ne peut toujours PAS : modifier les prix, changer le stock,
-- supprimer des produits ou vider le panier d'une autre cliente.