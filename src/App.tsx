import { Suspense, lazy } from 'react';
import { useTranslation } from 'react-i18next';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthGuard, AuthRuntime } from '@/components/AuthGuard';
import { ROUTES } from '@/constants';
import { hasOidcCallbackParams, isLogtoCallbackPath } from '@/features/auth/logto-session';
import { ErrorBoundary } from './components/ErrorBoundary';

const Layout = lazy(async () => ({ default: (await import('./components/Layout')).Layout }));
const PersonaSectionLayout = lazy(async () => ({ default: (await import('./components/PersonaSectionLayout')).PersonaSectionLayout }));
const PersonaLandingPage = lazy(async () => ({ default: (await import('./pages/PersonaLandingPage')).PersonaLandingPage }));
const ChatView = lazy(async () => ({ default: (await import('./pages/ChatView')).ChatView }));
const PersonaEditList = lazy(async () => ({ default: (await import('./pages/PersonaEditList')).PersonaEditList }));
const PersonaEditPage = lazy(async () => ({ default: (await import('./pages/PersonaEditPage')).PersonaEditPage }));
const ProductListPage = lazy(async () => ({ default: (await import('./pages/ProductListPage')).ProductListPage }));
const ProductFormPage = lazy(async () => ({ default: (await import('./pages/ProductFormPage')).ProductFormPage }));
const ProductTestPage = lazy(async () => ({ default: (await import('./pages/ProductTestPage')).ProductTestPage }));
const KnowledgeLayout = lazy(async () => ({ default: (await import('./pages/knowledge/KnowledgeLayout')).KnowledgeLayout }));
const KnowledgeLibraryPage = lazy(async () => ({ default: (await import('./pages/knowledge/KnowledgeLibraryPage')).KnowledgeLibraryPage }));
const SharePage = lazy(async () => ({ default: (await import('./pages/SharePage')).SharePage }));
const SettingsPage = lazy(async () => ({ default: (await import('./pages/SettingsPage')).SettingsPage }));
const UserPage = lazy(async () => ({ default: (await import('./pages/UserPage')).UserPage }));
const ChatModelLabPage = lazy(async () => ({ default: (await import('./pages/ChatModelLabPage')).ChatModelLabPage }));
const ChatModelLabRouteGuard = lazy(async () => ({ default: (await import('./components/ChatModelLabRouteGuard')).ChatModelLabRouteGuard }));
const KnowledgeRouteGuard = lazy(async () => ({ default: (await import('./components/KnowledgeRouteGuard')).KnowledgeRouteGuard }));

function RouteFallback() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background">
      <span role="status" aria-label={t('common.loading')} className="relative inline-flex h-10 w-10">
        <span className="absolute inset-0 rounded-full border-2 border-primary/20" />
        <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-primary" />
      </span>
    </div>
  );
}

function HomeRedirect() {
  const location = useLocation();
  if (hasOidcCallbackParams(location.search) || isLogtoCallbackPath(location.pathname)) {
    return <Navigate to={`/callback${location.search}${location.hash}`} replace />;
  }
  return <Navigate to={`${ROUTES.PERSONA}${location.search}${location.hash}`} replace />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthRuntime>
        <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/callback" element={<AuthGuard />} />
          <Route element={<AuthGuard />}>
            <Route element={<Layout />}>
              <Route path="/persona" element={<PersonaSectionLayout />}>
                <Route index element={<PersonaLandingPage />} />
                <Route path="pool" element={<Navigate to={ROUTES.PERSONA_MANAGEMENT} replace />} />
                <Route path="chat" element={<ChatView />} />
                <Route path="chat/history" element={<Navigate to={ROUTES.PERSONA_CHAT} replace />} />
                <Route path="chat/:convId" element={<ChatView />} />
                <Route path="management" element={<PersonaEditList />} />
                <Route path="management/new" element={<PersonaEditPage />} />
                <Route path="management/:id" element={<PersonaEditPage />} />
              </Route>
              <Route path={ROUTES.USER} element={<UserPage />} />
              <Route
                path={ROUTES.CHAT_MODEL_LAB}
                element={(
                  <ChatModelLabRouteGuard>
                    <ChatModelLabPage />
                  </ChatModelLabRouteGuard>
                )}
              />
              <Route path={ROUTES.SETTINGS} element={<SettingsPage />} />
              <Route
                path={`${ROUTES.KNOWLEDGE}/documents/:id`}
                element={<Navigate to={ROUTES.KNOWLEDGE} replace />}
              />
              <Route path={ROUTES.KNOWLEDGE} element={<KnowledgeRouteGuard><KnowledgeLayout /></KnowledgeRouteGuard>}>
                <Route index element={<KnowledgeLibraryPage />} />
                <Route path="text" element={<Navigate to={ROUTES.KNOWLEDGE} replace />} />
                <Route path="image" element={<Navigate to={ROUTES.KNOWLEDGE} replace />} />
                <Route path="activity" element={<Navigate to={ROUTES.KNOWLEDGE} replace />} />
              </Route>
              <Route path={ROUTES.IDEA} element={<ProductListPage />} />
              <Route path={ROUTES.IDEA_NEW} element={<ProductFormPage />} />
              <Route path={`${ROUTES.IDEA}/test/:id`} element={<ProductTestPage />} />
            </Route>
          </Route>
          <Route path="/share/:shareId" element={<SharePage />} />
          <Route path="/" element={<HomeRedirect />} />
          <Route path="*" element={<HomeRedirect />} />
        </Routes>
        </Suspense>
        </AuthRuntime>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
