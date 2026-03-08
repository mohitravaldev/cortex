export interface VectorRow {
  id: string;
  objectType: string;
  objectId: string;
  chunkIndex: number;
  text: string;
  score: number;
}

export interface IVectorAdapter {
  /**
   * Search for the top-k most similar vectors to the given query vector.
   * @param queryVector  Embedding vector for the query
   * @param topK         Maximum number of results to return
   * @returns            Ranked list of matching vector rows with cosine scores
   */
  search(queryVector: number[], topK: number): Promise<VectorRow[]>;
}

export const VECTOR_ADAPTER_TOKEN = 'VECTOR_ADAPTER';
