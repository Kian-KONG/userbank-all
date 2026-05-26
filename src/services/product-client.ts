import type { ProductChatRequest, ProductChatResponse, MediaUploadResponse } from '../types/product';
import { apiClient } from './api-client';

export const productClient = {
  async uploadMedia(file: File): Promise<MediaUploadResponse> {
    return apiClient.uploadMedia(file);
  },

  async chat(body: ProductChatRequest): Promise<ProductChatResponse> {
    return apiClient.productChat({
      messages: body.messages.map((m) => ({ role: m.role, content: m.content })),
      media_ids: body.media_ids,
      collection_id: body.collection_id,
    });
  },
};
