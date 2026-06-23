declare module 'ali-oss' {
  interface OSSOptions {
    region: string;
    bucket?: string;
    accessKeyId: string;
    accessKeySecret: string;
    stsToken?: string;
    endpoint?: string;
    internal?: boolean;
    secure?: boolean;
    cname?: boolean;
    timeout?: number;
  }

  interface SignatureUrlOptions {
    expires?: number;
    method?: string;
    'Content-Type'?: string;
    process?: string;
    response?: Record<string, string>;
  }

  type GetObjectResult = { content: Buffer; res: { status: number; headers: Record<string, string> } };

  class OSS {
    constructor(options: OSSOptions);
    put(name: string, content: Buffer | string, options?: Record<string, unknown>): Promise<{ name: string; url: string }>;
    get(name: string, options?: Record<string, unknown>): Promise<GetObjectResult>;
    delete(name: string, options?: Record<string, unknown>): Promise<unknown>;
    getBucketInfo(name?: string, options?: Record<string, unknown>): Promise<{ bucket: unknown; res: { status: number } }>;
    listBuckets(query?: Record<string, unknown>, options?: Record<string, unknown>): Promise<{ buckets: Array<{ name: string }> | null }>;
    signatureUrl(name: string, options?: SignatureUrlOptions): string;
  }

  export default OSS;
}
