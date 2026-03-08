import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { ILlmProvider } from './llm-provider.interface';

@Injectable()
export class GeminiAdapter implements ILlmProvider {
  private readonly logger = new Logger(GeminiAdapter.name);
  private readonly genAI: GoogleGenerativeAI;
  private readonly apiKey: string;
  private readonly chatModelName = 'gemini-2.5-flash-lite';
  private readonly visionModelName = 'gemini-2.5-flash-lite';
  private readonly temperature = 0.2;

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.getOrThrow<string>('GEMINI_API_KEY');
    this.genAI = new GoogleGenerativeAI(this.apiKey);
  }

  async embed(text: string): Promise<number[]> {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key=${this.apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: { parts: [{ text }] },
        }),
      },
    );
    if (response.status === 429) {
      throw new HttpException(
        'Gemini free tier quota exceeded. Please wait or upgrade your API plan.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const data = await response.json();
    return data.embedding.values;
  }

  async complete(prompt: string): Promise<string> {
    this.logger.debug('Requesting completion from Gemini');
    const model = this.genAI.getGenerativeModel({
      model: this.chatModelName,
      generationConfig: { temperature: this.temperature },
    });
    try {
      const result = await model.generateContent(prompt);
      return result.response.text();
    } catch (e) {
      this._rethrowIfQuotaError(e);
    }
  }

  /**
   * Send a base64-encoded image or PDF to Gemini Vision and return the
   * extracted text. Supports JPEG, PNG, WEBP, and PDF inline data.
   */
  async visionOcr(base64Data: string, mimeType: string): Promise<string> {
    this.logger.debug(`Running vision OCR via Gemini (mimeType=${mimeType})`);
    const model = this.genAI.getGenerativeModel({ model: this.visionModelName });
    try {
      const result = await model.generateContent([
        {
          inlineData: { data: base64Data, mimeType },
        },
        {
          text: 'Extract all text content from this document. Return only the extracted text, preserving the original structure and layout where possible. Do not add any commentary.',
        },
      ]);
      return result.response.text();
    } catch (e) {
      this._rethrowIfQuotaError(e);
    }
  }

  /** Detects Gemini 429 / RESOURCE_EXHAUSTED errors and re-throws as HTTP 429. */
  private _rethrowIfQuotaError(e: unknown): never {
    const msg = e instanceof Error ? e.message : String(e);
    if (
      msg.includes('429') ||
      msg.includes('RESOURCE_EXHAUSTED') ||
      msg.includes('quota')
    ) {
      this.logger.warn('Gemini quota exceeded (429)');
      throw new HttpException(
        'Gemini free tier quota exceeded. Please wait or upgrade your API plan.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    throw e;
  }
}
