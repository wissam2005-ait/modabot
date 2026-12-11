import { generateText } from "ai";
import { google } from "@ai-sdk/google";

export async function GET() {
  try {
    const { text } = await generateText({
      model: google("gemini-3.5-flash-lite"),
      prompt: "Dis bonjour en une phrase courte, en français.",
    });
    return Response.json({ ok: true, reponse: text });
  } catch (erreur) {
    console.error("[API test]", erreur);
    return Response.json({ ok: false, erreur: "Échec de l'appel à l'IA, voir le terminal." }, { status: 500 });
  }
}