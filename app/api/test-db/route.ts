// ─────────────────────────────────────────────────────────────
// app/api/test-db/route.ts
// Route de TEST : vérifie que Next.js arrive à lire la base.
// (On la supprimera à la fin du projet.)
// ─────────────────────────────────────────────────────────────

import { db } from "@/lib/db";

export async function GET() {
  try {
    // Requête PRÉPARÉE 🔒 : $1 est remplacé par la valeur du tableau, envoyée à part.
    // En PostgreSQL, on écrit $1, $2... (en MySQL, c'était "?").
    const { rows } = await db.query(
      `SELECT p.nom, p.prix, v.taille, v.couleur, v.stock
       FROM variantes v
       JOIN produits p ON p.id = v.produit_id   -- on relie chaque variante à son produit
       WHERE v.stock > $1                        -- seulement les variantes en stock
       ORDER BY p.nom`,
      [0] // valeur de $1
    );

    // rows = le tableau des lignes trouvées
    return Response.json({ ok: true, nombre: rows.length, variantes: rows });
  } catch (erreur) {
    // Le détail reste dans le terminal, le navigateur reçoit un message simple
    console.error("[API test-db]", erreur);
    return Response.json({ ok: false, erreur: "Connexion à la base impossible." }, { status: 500 });
  }
}