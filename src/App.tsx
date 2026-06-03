import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthGuard } from './components/AuthGuard';
import { Layout } from './components/Layout';
import { PersonaSectionLayout } from './components/PersonaSectionLayout';
import { PersonaLandingPage } from './pages/PersonaLandingPage';
import { PersonaPool } from './pages/PersonaPool';
import { ChatView } from './pages/ChatView';
import { PersonaEditList } from './pages/PersonaEditList';
import { PersonaEditPage } from './pages/PersonaEditPage';
import { ProductPage } from './pages/ProductPage';
import { ProductListPage } from './pages/ProductListPage';
import { ProductFormPage } from './pages/ProductFormPage';
import { ProductTestPage } from './pages/ProductTestPage';
import { KnowledgePage } from './pages/KnowledgePage';
import { ChunkPage } from './pages/ChunkPage';
import { SharePage } from './pages/SharePage';
import { ROUTES } from '@/constants';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/callback" element={<AuthGuard />} />
        <Route element={<AuthGuard />}>
          <Route element={<Layout />}>
            <Route path="/persona" element={<PersonaSectionLayout />}>
              <Route index element={<PersonaLandingPage />} />
              <Route path="pool" element={<PersonaPool />} />
              <Route path="chat" element={<ChatView />} />
              <Route path="chat/history" element={<Navigate to={ROUTES.PERSONA_CHAT} replace />} />
              <Route path="chat/product" element={<ProductPage />} />
              <Route path="chat/:convId" element={<ChatView />} />
              <Route path="management" element={<PersonaEditList />} />
              <Route path="management/new" element={<PersonaEditPage />} />
              <Route path="management/:id" element={<PersonaEditPage />} />
            </Route>
            <Route path={ROUTES.KNOWLEDGE} element={<KnowledgePage />} />
            <Route path="/knowledge/chunks/:id" element={<ChunkPage />} />
            <Route path="/product" element={<ProductListPage />} />
            <Route path="/product/new" element={<ProductFormPage />} />
            <Route path="/product/test/:id" element={<ProductTestPage />} />
          </Route>
        </Route>
        <Route path="/share/:shareId" element={<SharePage />} />
        <Route path="/" element={<Navigate to={ROUTES.PERSONA} replace />} />
        <Route path="*" element={<Navigate to={ROUTES.PERSONA} replace />} />
      </Routes>
    </BrowserRouter>
  );
}
