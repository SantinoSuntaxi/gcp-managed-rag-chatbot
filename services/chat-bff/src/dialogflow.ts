import { SessionsClient } from "@google-cloud/dialogflow-cx";
import { config } from "./config.js";

// Cliente del agente conmutable por APP_MODE:
//   - local: mock determinista (sin red, sin costo) para dev y tests.
//   - gcp:   Conversational Agents (Dialogflow CX) real vía detectIntent.
// Aislar el SDK aquí permite testear todo el BFF sin tocar GCP. Ver ADR-0002.

export interface AgentClient {
  // Devuelve la respuesta por fragmentos (para SSE).
  streamReply(sessionId: string, message: string): AsyncIterable<string>;
}

function projectId(): string {
  return config.GCP_PROJECT_ID || config.GOOGLE_CLOUD_PROJECT;
}

class MockAgentClient implements AgentClient {
  async *streamReply(_sessionId: string, message: string): AsyncIterable<string> {
    const canned = `Mock RAG: recibí "${message}". Aquí iría la respuesta grounded del corpus de la telco.`;
    for (const word of canned.split(" ")) yield word + " ";
  }
}

class DialogflowCxClient implements AgentClient {
  private client: SessionsClient;

  constructor() {
    if (!config.DIALOGFLOW_AGENT_ID) {
      throw new Error("Falta DIALOGFLOW_AGENT_ID (el ID del agente de Conversational Agents)");
    }
    // Endpoint regional: para locations distintas de 'global' hay que apuntar al
    // endpoint de esa región, o la API responde NOT_FOUND.
    const loc = config.DIALOGFLOW_LOCATION;
    const apiEndpoint = loc === "global" ? "dialogflow.googleapis.com" : `${loc}-dialogflow.googleapis.com`;
    this.client = new SessionsClient({ apiEndpoint });
  }

  async *streamReply(sessionId: string, message: string): AsyncIterable<string> {
    // El sessionId mantiene el contexto de la conversación (multi-turno).
    const sessionPath = this.client.projectLocationAgentSessionPath(
      projectId(),
      config.DIALOGFLOW_LOCATION,
      config.DIALOGFLOW_AGENT_ID,
      sessionId,
    );

    const [response] = await this.client.detectIntent({
      session: sessionPath,
      queryInput: {
        text: { text: message },
        languageCode: config.DIALOGFLOW_LANGUAGE_CODE,
      },
    });

    const messages = response.queryResult?.responseMessages ?? [];
    let emitted = false;
    for (const m of messages) {
      for (const text of m.text?.text ?? []) {
        if (!text) continue;
        emitted = true;
        // Emitir palabra por palabra para el efecto de streaming en el widget.
        for (const word of text.split(" ")) yield word + " ";
      }
    }
    if (!emitted) {
      yield "No encontré información sobre eso. ¿Puedes reformular tu pregunta?";
    }
  }
}

export function makeAgentClient(): AgentClient {
  return config.APP_MODE === "gcp" ? new DialogflowCxClient() : new MockAgentClient();
}
