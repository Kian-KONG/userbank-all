import type {
  ProductChatRequest,
  ProductChatResponse,
  MediaUploadResponse,
  MediaType,
} from '../types/product';
import { MOCK_DELAYS } from '@/mocks/data';
import { apiClient } from './api-client';

// ─── Mock client ────────────────────────────────────────────────────

function delay(ms: number = MOCK_DELAYS.MEDIUM): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

let mediaIdCounter = 1;

export const productClient = {
  async uploadMedia(file: File): Promise<MediaUploadResponse> {
    await delay(MOCK_DELAYS.UPLOAD);
    const ext = file.name.split('.').pop()?.toLowerCase();
    let type: MediaType = 'image';
    if (ext && ['mp4', 'mov', 'webm', 'avi'].includes(ext)) {
      type = 'video';
    }

    return {
      id: `media-${mediaIdCounter++}`,
      url: URL.createObjectURL(file),
      type,
      name: file.name,
    };
  },

  async chat(body: ProductChatRequest): Promise<ProductChatResponse> {
    await delay(MOCK_DELAYS.CHAT);

    const lastMsg = body.messages[body.messages.length - 1];
    const hasMedia = (body.media_ids?.length ?? 0) > 0;

    let answer: string;
    if (hasMedia) {
      answer = `I've analyzed the ${body.media_ids!.length} media file(s) you uploaded.\n\n${lastMsg.content}\n\n**Analysis result:** The uploaded content appears to contain relevant information for your query. When the real multimodal backend is connected, you'll get detailed analysis of images and video content here.`;
    } else {
      answer = `Thanks for your message about "${lastMsg.content.slice(0, 60)}...".\n\nThis is a mock product assistant response. The real endpoint will provide detailed product insights based on your query and any attached media.`;
    }

    return {
      answer,
      citations: [
        {
          id: 'c1',
          title: 'Product Documentation',
          url: 'https://example.com/docs',
          snippet: 'Relevant section from product docs.',
        },
      ],
      usage: {
        prompt_tokens: 120,
        completion_tokens: 60,
        total_tokens: 180,
      },
    };
  },
};

// ─── Real API client ────────────────────────────────────────────────

export const realProductClient = {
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
