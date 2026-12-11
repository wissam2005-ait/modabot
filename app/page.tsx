// ─────────────────────────────────────────────────────────────
// app/page.tsx
// La page du chatbot (NAVIGATEUR) : accueil, bulles, badges d'outils,
// confirmation du panier. Les styles sont dans page.module.css.
// Aucun secret ici : ni clé, ni modèle, ni prompt, ni identifiant de panier.
// ─────────────────────────────────────────────────────────────

"use client";

import { useChat } from "@ai-sdk/react";
// Relance automatiquement la conversation quand la cliente a répondu à une confirmation
import { lastAssistantMessageIsCompleteWithApprovalResponses } from "ai";
// useRef : une "référence" vers un élément HTML ; useEffect : exécuter du code après l'affichage
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
// Les classes du CSS Module : styles.bulle, styles.badge…
import styles from "./page.module.css";

// ─── Les textes des badges d'outils : [pendant, terminé] ───
const LIBELLES_OUTILS: Record<string, [string, string]> = {
  "tool-verifierStock": ["Vérification du stock", "Stock vérifié"],
  "tool-calculerPrix": ["Calcul du prix", "Prix calculé"],
  "tool-chercherDansLaDocumentation": ["Recherche dans la documentation", "Documentation consultée"],
  "tool-ajouterAuPanier": ["Ajout au panier", "Panier mis à jour"],
};

// ─── Les suggestions de l'écran d'accueil ───
const SUGGESTIONS = [
  "Quelles robes avez-vous ?",
  "La robe courte rouge en M est disponible ?",
  "Quels sont les délais de livraison ?",
  "Quelle taille choisir ?",
];

// ─── La forme d'un morceau "outil" (on n'a besoin que de ces champs) ───
type PartieOutil = {
  type: string;                                   // ex : "tool-verifierStock"
  state: string;                                  // ex : "input-available", "output-available"…
  input?: { produit?: string; taille?: string; couleur?: string; quantite?: number };
  approval?: { id: string };                      // présent quand une confirmation est demandée
};

export default function Page() {
  const [input, setInput] = useState("");

  const { messages, sendMessage, status, addToolApprovalResponse } = useChat({
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  });

  const enCours = status === "submitted" || status === "streaming";

  // Référence vers un élément invisible placé tout en bas de la conversation
  const finRef = useRef<HTMLDivElement>(null);

  // Après chaque nouveau message (ou changement de statut), on fait défiler jusqu'en bas
  useEffect(() => {
    finRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, status]);

  // Envoie un texte (depuis le champ ou depuis une suggestion)
  function envoyerTexte(texte: string) {
    if (!texte.trim() || enCours) return;  // rien de vide, pas de double envoi
    sendMessage({ text: texte });
    setInput("");
  }

  // Envoi du formulaire (bouton ou touche Entrée)
  function envoyer(e: React.FormEvent) {
    e.preventDefault();                     // pas de rechargement de la page
    envoyerTexte(input);
  }

  // ─── Affichage d'un morceau "outil" ───
  function afficherOutil(outil: PartieOutil, cle: string) {
    // 1) Demande de confirmation pour l'ajout au panier
    if (outil.type === "tool-ajouterAuPanier" && outil.state === "approval-requested" && outil.approval) {
      const id = outil.approval.id;          // identifiant de la demande de confirmation
      const e = outil.input ?? {};           // ce que l'IA veut ajouter
      return (
        <div key={cle} className={styles.carteConfirmation}>
          <p>
            🛒 Ajouter au panier : <strong>{e.quantite} × {e.produit}</strong> ({e.taille}, {e.couleur}) ?
          </p>
          <div className={styles.boutons}>
            <button
              className={styles.boutonPrincipal}
              onClick={() => addToolApprovalResponse({ id, approved: true })}
            >
              Confirmer
            </button>
            <button
              className={styles.boutonSecondaire}
              onClick={() => addToolApprovalResponse({ id, approved: false })}
            >
              Annuler
            </button>
          </div>
        </div>
      );
    }

    // 2) Ajout refusé par la cliente
    if (outil.state === "output-denied") {
      return (
        <span key={cle} className={styles.badge}>
          ✕ Ajout annulé
        </span>
      );
    }

    // 3) Les autres cas : un badge "en cours" (avec spinner) ou "terminé" (avec ✓)
    const [pendant, termine] = LIBELLES_OUTILS[outil.type] ?? ["Recherche", "Recherche terminée"];
    const fini = outil.state === "output-available";

    return (
      <span key={cle} className={`${styles.badge} ${fini ? styles.badgeTermine : ""}`}>
        {fini ? "✓" : <span className={styles.spinner} />}
        {fini ? termine : pendant}
      </span>
    );
  }

  return (
    <div className={styles.page}>
      {/* ─── En-tête ─── */}
      <header className={styles.entete}>
        <div className={styles.logo}>👗</div>
        <div>
          <h1 className={styles.titre}>ModaBot</h1>
          <p className={styles.statut}>Votre conseillère mode · en ligne</p>
        </div>
      </header>

      {/* ─── Conversation ─── */}
      <main className={styles.conversation}>
        {/* Écran d'accueil : seulement s'il n'y a encore aucun message */}
        {messages.length === 0 && (
          <div className={styles.accueil}>
            <h2>Bonjour ! 👋</h2>
            <p>Je vous aide à trouver la tenue idéale, à vérifier le stock et à répondre à vos questions.</p>
            <div className={styles.suggestions}>
              {SUGGESTIONS.map((s) => (
                <button key={s} className={styles.suggestion} onClick={() => envoyerTexte(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Les messages */}
        {messages.map((message) => {
          const estCliente = message.role === "user";
          return (
            <div
              key={message.id}
              className={`${styles.ligne} ${estCliente ? styles.ligneCliente : ""}`}
            >
              {/* Avatar seulement pour le bot */}
              {!estCliente && <div className={styles.avatar}>🤖</div>}

              <div className={`${styles.bulle} ${estCliente ? styles.bulleCliente : styles.bulleBot}`}>
                {message.parts.map((part, i) => {
                  const cle = `${message.id}-${i}`;

                  // Texte : affiché en Markdown (🔒 le HTML brut n'est pas exécuté)
                  if (part.type === "text") {
                    return (
                      <div key={cle} className={styles.markdown}>
                        <ReactMarkdown>{part.text}</ReactMarkdown>
                      </div>
                    );
                  }

                  // Outil : badge ou carte de confirmation
                  if (part.type.startsWith("tool-")) {
                    return afficherOutil(part as unknown as PartieOutil, cle);
                  }

                  return null; // autres types : non affichés
                })}
              </div>
            </div>
          );
        })}

        {/* "ModaBot écrit…" : trois points animés en attendant le début de la réponse */}
        {status === "submitted" && (
          <div className={styles.ligne}>
            <div className={styles.avatar}>🤖</div>
            <div className={`${styles.bulle} ${styles.bulleBot}`}>
              <span className={styles.points} aria-label="ModaBot écrit">
                <span />
                <span />
                <span />
              </span>
            </div>
          </div>
        )}

        {/* Erreur : message simple (le détail est dans le terminal du serveur) */}
        {status === "error" && (
          <p className={styles.erreur}>Une erreur est survenue, réessayez dans un instant.</p>
        )}

        {/* Élément invisible : sert de "cible" pour le défilement automatique */}
        <div ref={finRef} />
      </main>

      {/* ─── Barre de saisie ─── */}
      <div className={styles.barreSaisie}>
        <form onSubmit={envoyer} className={styles.formulaire}>
          <input
            className={styles.champ}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Posez votre question…"
            maxLength={500}                 // confort uniquement : la vraie limite est sur le serveur
            aria-label="Votre message"      // accessibilité : nom du champ pour les lecteurs d'écran
          />
          <button
            type="submit"
            className={styles.boutonEnvoyer}
            disabled={enCours || !input.trim()}
            aria-label="Envoyer"
          >
            ➤
          </button>
        </form>
      </div>
    </div>
  );
}