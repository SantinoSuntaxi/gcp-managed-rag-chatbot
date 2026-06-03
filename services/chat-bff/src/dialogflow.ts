import { config } from "./config.js";

// Cliente del agente conmutable por MODE:
//   - local: mock determinista (sin red, sin costo) para dev y tests.
//   - gcp:   Conversational Agents (Dialogflow CX) real vía streamingDetectIntent.
// Aislar el SDK aquí permite testear todo el BFF sin tocar GCP. Ver ADR-0002.

export interface AgentReply {
  text: string;
  citations: Array<{ title: string; uri: string }>;
}

export interface AgentClient {
  // Devuelve la respuesta por fragmentos (para SSE). El mock emite trozos.
  streamReply(sessionId: string, message: string): AsyncIterable<string>;
}

class MockAgentClient implements AgentClient {
  async *streamReply(_sessionId: string, message: string): AsyncIterable<string> {
    const canned = `Mock RAG: recibí "${message}". Aquí iría la respuesta grounded del corpus de la telco.`;
    for (const word of canned.split(" ")) {
      yield word + " ";
    }
  }
}

class DialogflowCxClient implements AgentClient {
  async *streamReply(_sessionId: string, _message: string): AsyncIterable<string> {
    // TODO(T-302): integrar @google-cloud/dialogflow-cx SessionsClient.streamingDetectIntent
    //   - construir session path con GCP_PROJECT_ID, DIALOGFLOW_LOCATION, DIALOGFLOW_AGENT_ID
    //   - languageCode = DIALOGFLOW_LANGUAGE_CODE
    //   - mapear queryResult.responseMessages -> fragmentos de texto + citaciones del data store
    throw new Error("DialogflowCxClient no implementado todavía (Fase 3, T-302)");
  }
}

export function makeAgentClient(): AgentClient {
  return config.APP_MODE === "gcp" ? new DialogflowCxClient() : new MockAgentClient();
}
