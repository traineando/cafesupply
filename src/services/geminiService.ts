import { GoogleGenAI } from "@google/genai";
import { Product, Order } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export async function getSmartSuggestions(products: Product[], history: Order[]) {
  const prompt = `
    Actúa como un asistente experto en suministros de cafetería para oficinas y bares.
    Basado en el catálogo de productos y el historial de pedidos, sugiere qué productos podrían necesitar reponerse pronto o qué combinaciones son ideales.
    
    Catálogo: ${JSON.stringify(products.map(p => ({ name: p.name, category: p.category })))}
    Historial: ${JSON.stringify(history.map(h => ({ date: h.date, items: h.items.map(i => i.name) })))}
    
    Responde en español, de forma concisa y profesional. Usa markdown.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
    });
    return response.text;
  } catch (error) {
    console.error("Gemini Error:", error);
    return "No se pudieron obtener sugerencias en este momento.";
  }
}
