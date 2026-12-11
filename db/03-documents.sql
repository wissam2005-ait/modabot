-- ─────────────────────────────────────────────────────────────
-- db/03-documents.sql
-- La table des morceaux de documents (chunks) pour le RAG.
-- ─────────────────────────────────────────────────────────────

CREATE TABLE documents (
  id          SERIAL PRIMARY KEY,
  source      TEXT NOT NULL,          -- métadonnée : le fichier d'origine (ex : faq.md)
  section     TEXT NOT NULL,          -- métadonnée : la rubrique (ex : Retours et échanges)
  contenu     TEXT NOT NULL,          -- le texte du morceau
  embedding   vector(768) NOT NULL,   -- le vecteur : 768 nombres (même taille que dans le code !)
  indexe_le   TIMESTAMPTZ NOT NULL DEFAULT now()  -- date d'indexation
);

-- Index vectoriel HNSW : la recherche reste rapide même avec des millions de morceaux.
-- vector_cosine_ops = on mesure la ressemblance avec la distance COSINUS.
CREATE INDEX documents_embedding_idx ON documents
  USING hnsw (embedding vector_cosine_ops);

-- Le chatbot peut seulement LIRE les documents (moindre privilège 🔒).
-- Seul le script d'indexation, avec le compte admin, pourra écrire.
GRANT SELECT ON documents TO chatbot;