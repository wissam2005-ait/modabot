// ─────────────────────────────────────────────────────────────
// lib/catalogue.ts
// Le catalogue vient maintenant de la base PostgreSQL.
// Si le propriétaire ajoute un produit dans la base, ModaBot le voit au message suivant.
// ─────────────────────────────────────────────────────────────

// La connexion à la base (compte "chatbot", lecture seule)
import { db } from "./db";

// Le type d'une ligne renvoyée par la requête ci-dessous
type LigneCatalogue = {
  nom: string;
  prix: string;            // NUMERIC → renvoyé en texte par pg (ex : "45.00")
  tailles: string | null;  // null si le produit n'a aucune variante
  couleurs: string | null;
};

// "async" : on doit attendre la réponse de la base, donc la fonction renvoie une Promise.
export async function catalogueEnTexte(): Promise<string> {
  // Requête sans aucune valeur venant de l'extérieur : pas de $1 nécessaire ici.
  const { rows } = await db.query<LigneCatalogue>(
    `SELECT p.nom,
            p.prix,
            -- string_agg rassemble toutes les tailles d'un produit en un seul texte : "M, S"
            string_agg(DISTINCT v.taille, ', ')  AS tailles,
            string_agg(DISTINCT v.couleur, ', ') AS couleurs
     FROM produits p
     LEFT JOIN variantes v ON v.produit_id = p.id   -- LEFT : on garde aussi les produits sans variante
     GROUP BY p.id                                  -- une ligne par produit
     ORDER BY p.nom`
  );

  // On transforme chaque ligne en texte pour le prompt :
  // "- Robe courte : 45 € | tailles : M, S | couleurs : noir, rouge"
  return rows
    .map(
      (r) =>
        `- ${r.nom} : ${Number(r.prix)} € | tailles : ${r.tailles ?? "aucune"} | couleurs : ${r.couleurs ?? "aucune"}`
    )
    .join("\n");
}