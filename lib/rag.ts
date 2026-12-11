// ─────────────────────────────────────────────────────────────
// lib/rag.ts
// PHASE 2 du RAG : trouve les morceaux de documents les plus proches d'une question.
// Utilisé par l'outil chercherDansLaDocumentation (serveur uniquement).
// ─────────────────────────────────────────────────────────────

import { embed } from "ai";               // calcule UN embedding
import { google } from "@ai-sdk/google";
import { db } from "./db";                // compte "chatbot" : lecture seule 🔒

// ⚠️ Même modèle et même taille que dans scripts/indexer.ts !
const MODELE_EMBEDDING = google.embedding("gemini-embedding-001");
const DIMENSIONS = 768;

// Nombre maximum de morceaux renvoyés (le "top-k")
const TOP_K = 4;

// Score minimum : en dessous, le morceau est jugé hors sujet.
// La bonne valeur dépend du modèle : regarde les scores dans le terminal et ajuste.
const SCORE_MINIMUM = 0.55;

// Le type d'un résultat
export type ResultatRag = { source: string; section: string; contenu: string; similarite: number };

export async function chercherDocuments(question: string): Promise<ResultatRag[]> {
  // 1. L'embedding de la QUESTION (avec le même modèle que les documents)
  const { embedding } = await embed({
    model: MODELE_EMBEDDING,
    value: question,
    providerOptions: {
      google: {
        outputDimensionality: DIMENSIONS,
        taskType: "RETRIEVAL_QUERY",   // "c'est une QUESTION qui cherche des documents"
      },
    },
  });

  // 2. La recherche par similarité dans PostgreSQL (requête préparée 🔒)
  //    <=> = distance cosinus (0 = identique). Donc similarité = 1 - distance.
  const { rows } = await db.query<ResultatRag>(
    `SELECT source, section, contenu,
            1 - (embedding <=> $1::vector) AS similarite
     FROM documents
     ORDER BY embedding <=> $1::vector   -- du plus proche au plus éloigné (utilise l'index HNSW)
     LIMIT $2`,
    [JSON.stringify(embedding), TOP_K]
  );

  // 3. Pour régler le score minimum : on affiche les scores dans le terminal du serveur
  console.log(
    "[RAG]",
    question,
    rows.map((r) => `${r.section} : ${Number(r.similarite).toFixed(2)}`)
  );

  // 4. On ne garde que les morceaux assez proches
  return rows.filter((r) => Number(r.similarite) >= SCORE_MINIMUM);
}