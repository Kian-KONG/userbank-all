import { useTranslation } from 'react-i18next';
import { ChatContainer } from "../features/chat/components/ChatContainer";

export function ChatPage() {
  const { t } = useTranslation();

  return (
    <main className="mx-auto flex min-h-dvh max-w-[720px] flex-col px-4 py-6">
      <h1 className="mb-4 border-b border-border pb-4 text-center text-xl font-semibold">
        {t('chat.pageTitle')}
      </h1>
      <ChatContainer />
    </main>
  );
}
