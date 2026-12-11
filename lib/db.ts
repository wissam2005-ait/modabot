// ─────────────────────────────────────────────────────────────
// lib/db.ts
// Connexion à PostgreSQL, partagée par tout le serveur.
// ⚠️ Ce fichier ne doit JAMAIS être importé dans une page "use client".
// ─────────────────────────────────────────────────────────────

// Pool = un "groupe" de connexions réutilisables.
// Plus rapide que d'ouvrir une nouvelle connexion à chaque requête.
import { Pool } from "pg";

// En développement, Next.js recharge les fichiers à chaque modification.
// Sans cette astuce, on créerait un nouveau Pool à chaque fois (et trop de connexions).
// On garde donc le Pool dans "globalThis", un objet qui survit aux rechargements.
const globalPourDb = globalThis as unknown as { pool?: Pool };

export const db =
  globalPourDb.pool ??
  new Pool({
    // L'adresse vient de .env : compte "chatbot" en LECTURE SEULE 🔒
    connectionString: process.env.DATABASE_URL,
    max: 5, // pas plus de 5 connexions en même temps
  });

// En développement, on mémorise le Pool pour le réutiliser au prochain rechargement.
if (process.env.NODE_ENV !== "production") globalPourDb.pool = db;