import { ProductChatContainer } from '../features/product/components/ProductChatContainer';

export function ProductPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[720px] flex-col px-4 py-6">
      <h1 className="mb-4 border-b border-border pb-4 text-center text-xl font-semibold">
        Product Chat
      </h1>
      <ProductChatContainer />
    </main>
  );
}
