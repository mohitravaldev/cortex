export interface ILlmProvider {
  /**
   * Generate an embedding vector for the given text.
   * @param text  Input text to embed
   * @returns     Embedding vector (float array, length = EMBEDDING_DIM)
   */
  embed(text: string): Promise<number[]>;

  /**
   * Generate a text completion given a full prompt.
   * @param prompt  Assembled prompt string (system + context + question)
   * @returns       Generated text response
   */
  complete(prompt: string): Promise<string>;

  /**
   * Extract text from an image or PDF using vision AI.
   * Optional — only implemented by providers that support multimodal input.
   *
   * @param base64Data  Base64-encoded file content (no data-URI prefix)
   * @param mimeType    MIME type, e.g. 'image/jpeg', 'image/png', 'application/pdf'
   * @returns           Extracted text from the document
   */
  visionOcr?(base64Data: string, mimeType: string): Promise<string>;
}

export const LLM_PROVIDER_TOKEN = 'LLM_PROVIDER';
