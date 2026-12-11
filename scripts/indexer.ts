// ─────────────────────────────────────────────────────────────
// scripts/indexer.ts
// PHASE 1 du RAG : lit les documents, les découpe, calcule les embeddings
// et les range dans PostgreSQL.
// À lancer à la main, à chaque fois que les documents changent :
//   npx tsx --env-file=.env scripts/indexer.ts
// ─────────────────────────────────────────────────────────────

import { readdir, readFile } from "node:fs/promises"; // lire les dossiers et les fichiers
import path from "node:path";                          // construire des chemins de fichiers
import { Pool } from "pg";                             // connexion PostgreSQL
import { embedMany } from "ai";                        // calcule plusieurs embeddings d'un coup
import { google } from "@ai-sdk/google";

// Le dossier des documents
const DOSSIER = path.join(process.cwd(), "documents");

// Le modèle d'embedding et la taille des vecteurs.
// ⚠️ Ils doivent être IDENTIQUES dans lib/rag.ts, sinon la recherche ne veut plus rien dire.
const MODELE_EMBEDDING = google.embedding("gemini-embedding-001");
const DIMENSIONS = 768;

// Connexion avec le compte ADMIN (le seul qui a le droit d'écrire dans "documents")
const db = new Pool({ connectionString: process.env.DATABASE_URL_ADMIN });

// Le type d'un morceau
type Morceau = { source: string; section: string; contenu: string };

// ─── Le découpage (chunking) PAR STRUCTURE ───────────────────
// On coupe à chaque titre "## " : un morceau = une rubrique = une idée.
function decouper(source: string, texte: string): Morceau[] {
  // Le titre principal "# ..." du document (s'il existe), pour donner du contexte
  const titre = texte.match(/^# (.+)$/m)?.[1] ?? source;

  // On sépare le texte à chaque ligne qui commence par "## "
  // (?=...) = on coupe AVANT le titre, pour le garder dans le morceau
  const blocs = texte.split(/^(?=## )/m);

  const morceaux: Morceau[] = [];
  for (const bloc of blocs) {
    // On ne garde que les blocs qui commencent par un titre de rubrique
    const correspondance = bloc.match(/^## (.+)$/m);
    if (!correspondance) continue; // (ex : la partie "# Titre" seule, sans contenu)

    const section = correspondance[1].trim();
    // Le texte de la rubrique, sans la ligne de titre
    const corps = bloc.replace(/^## .+$/m, "").trim();
    if (!corps) continue; // rubrique vide : on l'ignore

    // On ajoute le titre du document et la rubrique DANS le contenu :
    // ça donne du contexte à l'embedding ("Retours" + "FAQ Moda")
    morceaux.push({ source, section, contenu: `${titre} — ${section}\n${corps}` });
  }
  return morceaux;
}

// ─── Le programme principal ──────────────────────────────────
// Tout est dans une fonction "async" : on évite le problème du "top-level await"
// rencontré au jour 5 avec CommonJS.
async function main() {
  // 1. La liste des fichiers .md et .txt du dossier
  const fichiers = (await readdir(DOSSIER)).filter((f) => f.endsWith(".md") || f.endsWith(".txt"));
  console.log(`📂 ${fichiers.length} document(s) trouvé(s)`);

  for (const fichier of fichiers) {
    // 2. Lecture et découpage
    const texte = await readFile(path.join(DOSSIER, fichier), "utf-8");
    const morceaux = decouper(fichier, texte);
    if (morceaux.length === 0) {
      console.log(`⚠️ ${fichier} : aucune rubrique "## " trouvée, fichier ignoré`);
      continue;
    }

    // 3. Les embeddings de TOUS les morceaux du fichier, en un seul appel
    const { embeddings } = await embedMany({
      model: MODELE_EMBEDDING,
      values: morceaux.map((m) => m.contenu),
      providerOptions: {
        google: {
          outputDimensionality: DIMENSIONS,   // vecteurs de 768 nombres
          taskType: "RETRIEVAL_DOCUMENT",     // "ce sont des DOCUMENTS à retrouver"
        },
      },
    });

    // 4. Mise à jour : on supprime les anciens morceaux de ce fichier,
    //    puis on insère les nouveaux (grâce à la métadonnée "source")
    await db.query("DELETE FROM documents WHERE source = $1", [fichier]);

    for (let i = 0; i < morceaux.length; i++) {
      await db.query(
        // $4::vector = on convertit le texte "[0.1, 0.2, ...]" en type vector
        `INSERT INTO documents (source, section, contenu, embedding) VALUES ($1, $2, $3, $4::vector)`,
        [
          morceaux[i].source,
          morceaux[i].section,
          morceaux[i].contenu,
          JSON.stringify(embeddings[i]), // le tableau de nombres → texte "[0.1,0.2,...]"
        ]
      );
    }
    console.log(`✅ ${fichier} : ${morceaux.length} morceau(x) indexé(s)`);
  }
}

// On lance le programme, on affiche les erreurs éventuelles, puis on ferme la connexion
main()
  .catch((erreur) => {
    console.error("❌ Erreur pendant l'indexation :", erreur);
    process.exitCode = 1; // code de sortie "échec"
  })
  .finally(() => db.end());