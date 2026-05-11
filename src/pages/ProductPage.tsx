import { useTranslation } from 'react-i18next';
import { ProductChatContainer } from '../features/product/components/ProductChatContainer';

export function ProductPage() {
  const { t } = useTranslation();

  return (
    <main className="mx-auto flex min-h-dvh max-w-[720px] flex-col px-4 py-6">
      <h1 className="mb-4 border-b border-border pb-4 text-center text-xl font-semibold">
        {t('product.pageTitle')}
      </h1>
      <ProductChatContainer />
    </main>
  );
}
