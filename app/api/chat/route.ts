// ─────────────────────────────────────────────────────────────
// app/api/chat/route.ts
// Le "chef d'orchestre" : modèle + prompt système + outils + panier de la cliente.
// ─────────────────────────────────────────────────────────────

import {
  streamText,                     // appel à l'IA en streaming
  UIMessage,                      // type d'un message de l'interface
  convertToModelMessages,         // format interface → format modèle
  createUIMessageStreamResponse,  // réponse HTTP en streaming
  toUIMessageStream,              // flux du modèle → flux pour useChat
  isStepCount,                    // condition d'arrêt : "pas plus de N étapes"
} from "ai";
import { google } from "@ai-sdk/google";
import { cookies } from "next/headers";            // pour lire et écrire les cookies
import { promptSysteme } from "@/lib/prompt";
import { verifierStock, calculerPrix, creerAjouterAuPanier, chercherDansLaDocumentation } from "@/lib/outils";
// Format d'un UUID, ex : 3f2b8c1e-9a4d-4e7f-b2c1-0d5e6f7a8b9c
// On vérifie le cookie : il vient du navigateur, donc on ne lui fait pas confiance 🔒
const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  const { messages }: { messages: UIMessage[] } = await req.json();

  // 🔒 Vérification de la conversation avant d'appeler l'IA
  if (!Array.isArray(messages) || messages.length > 50) {
    return Response.json({ erreur: "Conversation invalide ou trop longue." }, { status: 400 });
  }

  // ─── Le panier de la cliente (identité fournie par le SERVEUR) ───
  const magasinCookies = await cookies();
  let panierId = magasinCookies.get("panier_id")?.value;

  // Pas de cookie, ou cookie au format invalide : on crée un nouveau panier
  if (!panierId || !FORMAT_UUID.test(panierId)) {
    panierId = crypto.randomUUID(); // identifiant aléatoire, impossible à deviner
    magasinCookies.set("panier_id", panierId, {
      httpOnly: true,                                   // 🔒 illisible par le JavaScript de la page
      sameSite: "lax",                                  // 🔒 limite l'envoi depuis d'autres sites
      secure: process.env.NODE_ENV === "production",    // 🔒 HTTPS obligatoire en production
      path: "/",                                        // valable sur tout le site
      maxAge: 60 * 60 * 24 * 7,                         // durée de vie : 7 jours (en secondes)
    });
  }

  const result = streamText({
    model: google("gemini-3.5-flash-lite"),
    system: await promptSysteme(),
    messages: await convertToModelMessages(messages),

        tools: {
      verifierStock,                                    // lecture : base de données
      calculerPrix,                                     // lecture : base de données
      chercherDansLaDocumentation,                      // lecture : RAG sur les documents
      ajouterAuPanier: creerAjouterAuPanier(panierId),  // ACTION : avec confirmation
    },
    // 🔒 L'outil d'action attend l'accord de la cliente (boutons dans la page)
    // avant de s'exécuter. Les outils de lecture s'exécutent directement.
    toolApproval: {
      ajouterAuPanier: "user-approval",
    },

    stopWhen: isStepCount(5),   // plusieurs étapes, mais pas de boucle infinie
    temperature: 0.3,           // un vendeur précis
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}