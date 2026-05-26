import { useTranslation } from 'react-i18next';
import { ProductChatContainer } from '../features/product/components/ProductChatContainer';

export function ProductPage() {
  const { t } = useTranslation();

  return (
    <main className="mx-auto max-w-[720px] px-4 py-6 h-full flex flex-col">
      <div className="mb-4 border-b border-border pb-4">
        <h1 className="text-xl font-semibold">{t('product.evalTitle')}</h1>
        <p className="text-sm text-muted-foreground mt-1">{t('product.evalDesc')}</p>
      </div>
      <ProductChatContainer />
    </main>
  );
}
