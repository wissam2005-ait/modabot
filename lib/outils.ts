// ─────────────────────────────────────────────────────────────
// lib/outils.ts
// Les outils que ModaBot peut DEMANDER.
// C'est le SERVEUR qui les exécute : l'IA ne voit jamais la base, seulement le résultat.
// ─────────────────────────────────────────────────────────────

import { tool } from "ai";      // la fonction qui crée un outil
import { z } from "zod";        // pour décrire et vérifier les paramètres
import { db } from "./db";      // connexion (compte "chatbot", lecture seule 🔒)

// ─── Outil 1 : vérifier le stock (LECTURE) ───────────────────
export const verifierStock = tool({
  // La description : c'est en la lisant que l'IA décide d'utiliser l'outil.
  description:
    "Vérifie si une variante d'un produit (taille + couleur) existe et combien il en reste en stock. À utiliser quand la cliente demande si un article est disponible.",

  // Les paramètres que l'IA doit fournir.
  // Zod vérifie la FORME (texte, longueur). La base vérifiera l'EXISTENCE.
  inputSchema: z.object({
    produit: z.string().trim().min(1).max(50).describe("Nom du produit tel qu'il est écrit dans le catalogue, ex : Robe courte"),
    taille: z.string().trim().min(1).max(5).describe("Taille, ex : M, L, 38"),
    couleur: z.string().trim().min(1).max(20).describe("Couleur, ex : rouge"),
  }),

  // Le code exécuté par le serveur. Les paramètres sont DÉJÀ vérifiés par Zod.
  execute: async ({ produit, taille, couleur }) => {
    try {
      // Requête PRÉPARÉE 🔒 : $1, $2, $3 sont remplacés par les valeurs, envoyées à part.
      // LOWER / UPPER : on ignore les majuscules ("Rouge" = "rouge", "m" = "M").
      const { rows } = await db.query<{ stock: number }>(
        `SELECT v.stock
         FROM variantes v
         JOIN produits p ON p.id = v.produit_id
         WHERE LOWER(p.nom) = LOWER($1)
           AND UPPER(v.taille) = UPPER($2)
           AND LOWER(v.couleur) = LOWER($3)
         LIMIT 1`,
        [produit, taille, couleur]
      );

      // Aucune ligne trouvée : cette combinaison n'existe pas dans la boutique.
      if (rows.length === 0) {
        return { produit, taille, couleur, existe: false, stock: 0 };
      }

      // Sinon, on renvoie le stock. Ce résultat est envoyé à l'IA, qui rédige la réponse.
      return { produit, taille, couleur, existe: true, stock: rows[0].stock };
    } catch (erreur) {
      // Le détail technique reste dans le terminal du serveur...
      console.error("[outil verifierStock]", erreur);
      // ...et l'IA reçoit un message simple : elle dira poliment qu'elle ne peut pas vérifier.
      return { erreur: "Le stock est indisponible pour le moment." };
    }
  },
});

// ─── Outil 2 : calculer un prix total (LECTURE) ──────────────
export const calculerPrix = tool({
  description:
    "Calcule le prix total pour une quantité d'un produit. À utiliser quand la cliente demande combien coûtent plusieurs articles.",

  // 🔒 Pas de paramètre "prix" : le prix vient TOUJOURS de la base, jamais de l'IA.
  inputSchema: z.object({
    produit: z.string().trim().min(1).max(50).describe("Nom du produit, ex : T-shirt basique"),
    quantite: z.number().int().min(1).max(10).describe("Nombre d'articles, entre 1 et 10"),
  }),

  execute: async ({ produit, quantite }) => {
    try {
      // On cherche le VRAI prix dans la base (requête préparée 🔒)
      const { rows } = await db.query<{ nom: string; prix: string }>(
        `SELECT nom, prix FROM produits WHERE LOWER(nom) = LOWER($1) LIMIT 1`,
        [produit]
      );

      if (rows.length === 0) {
        return { produit, existe: false };
      }

      // Conversion du texte "45.00" en nombre 45
      const prixUnitaire = Number(rows[0].prix);

      // C'est le CODE qui calcule, pas l'IA (aucune erreur de calcul possible).
      // Math.round(... * 100) / 100 : on arrondit aux centimes.
      const total = Math.round(prixUnitaire * quantite * 100) / 100;

      return { produit: rows[0].nom, existe: true, quantite, prixUnitaire, total };
    } catch (erreur) {
      console.error("[outil calculerPrix]", erreur);
      return { erreur: "Le calcul du prix est indisponible pour le moment." };
    }
  },
});
// ─── Outil 3 : ajouter au panier (ACTION ⚠️) ─────────────────
// Ce n'est pas un simple outil, mais une FONCTION qui fabrique l'outil.
// Pourquoi ? Pour lui donner le panierId choisi par le SERVEUR (depuis le cookie).
// L'IA ne voit pas ce paramètre et ne peut donc pas viser le panier d'une autre cliente 🔒.
export function creerAjouterAuPanier(panierId: string) {
  return tool({
    description:
      "Ajoute un article au panier de la cliente. À utiliser uniquement quand elle demande clairement d'ajouter un article. Vérifie d'abord le stock avec verifierStock.",

    // Seulement le "quoi" et le "combien". Pas de prix, pas de panierId.
    inputSchema: z.object({
      produit: z.string().trim().min(1).max(50).describe("Nom du produit, ex : Robe courte"),
      taille: z.string().trim().min(1).max(5).describe("Taille, ex : M"),
      couleur: z.string().trim().min(1).max(20).describe("Couleur, ex : rouge"),
      quantite: z.number().int().min(1).max(10).describe("Nombre d'articles, entre 1 et 10"),
    }),

    // Ce code ne s'exécute QU'APRÈS le clic sur "Confirmer" (voir toolApproval dans la route).
    execute: async ({ produit, taille, couleur, quantite }) => {
      try {
        // 1. On cherche la variante et son stock (requête préparée 🔒)
        const { rows } = await db.query<{ id: number; stock: number; nom: string }>(
          `SELECT v.id, v.stock, p.nom
           FROM variantes v
           JOIN produits p ON p.id = v.produit_id
           WHERE LOWER(p.nom) = LOWER($1)
             AND UPPER(v.taille) = UPPER($2)
             AND LOWER(v.couleur) = LOWER($3)
           LIMIT 1`,
          [produit, taille, couleur]
        );

        // 2. La variante n'existe pas : on n'ajoute rien
        if (rows.length === 0) {
          return { ajoute: false, raison: "Cette combinaison produit / taille / couleur n'existe pas." };
        }

        const variante = rows[0];

        // 3. Pas assez de stock : on n'ajoute rien
        if (variante.stock < quantite) {
          return { ajoute: false, raison: `Stock insuffisant : il en reste ${variante.stock}.` };
        }

        // 4. Tout est bon : on AJOUTE au panier de CETTE cliente (panierId vient du serveur)
        await db.query(
          `INSERT INTO panier_articles (panier_id, variante_id, quantite) VALUES ($1, $2, $3)`,
          [panierId, variante.id, quantite]
        );

        // 5. Le résultat est envoyé à l'IA, qui confirme à la cliente
        return { ajoute: true, produit: variante.nom, taille, couleur, quantite };
      } catch (erreur) {
        console.error("[outil ajouterAuPanier]", erreur);
        return { ajoute: false, raison: "Le panier est indisponible pour le moment." };
      }
    },
  });
}
import { chercherDocuments } from "./rag";   // la recherche RAG
// ─── Outil 4 : chercher dans la documentation (LECTURE / RAG) ─
export const chercherDansLaDocumentation = tool({
  description:
    "Cherche dans les documents officiels de la boutique (FAQ, guide des tailles) : livraison, retours, échanges, remboursement, paiement, contact, choix de taille. À utiliser pour toute question sur ces sujets.",

  inputSchema: z.object({
    // L'IA reformule la question en une phrase COMPLÈTE (utile dans une conversation :
    // "Et pour la Belgique ?" → "Délai de livraison en Belgique")
    question: z
      .string()
      .trim()
      .min(3)
      .max(300)
      .describe("La question de la cliente, reformulée en une phrase complète et autonome"),
  }),

  execute: async ({ question }) => {
    try {
      const resultats = await chercherDocuments(question);

      // Aucun morceau assez proche : on le dit clairement à l'IA
      if (resultats.length === 0) {
        return { trouve: false, message: "Aucune information trouvée dans les documents de la boutique." };
      }

      // On renvoie les morceaux avec leur source, pour que l'IA puisse la citer
      return {
        trouve: true,
        documents: resultats.map((r) => ({
          source: `${r.source} — ${r.section}`,
          contenu: r.contenu,
        })),
      };
    } catch (erreur) {
      console.error("[outil chercherDansLaDocumentation]", erreur);
      return { trouve: false, message: "La documentation est indisponible pour le moment." };
    }
  },
});