import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { PersonaSectionLayout } from './components/PersonaSectionLayout';
import { PersonaPool } from './pages/PersonaPool';
import { ChatView } from './pages/ChatView';
import { PersonaEditList } from './pages/PersonaEditList';
import { PersonaEditPage } from './pages/PersonaEditPage';
import { ProductPage } from './pages/ProductPage';
import { KnowledgePage } from './pages/KnowledgePage';
import { ChunkPage } from './pages/ChunkPage';
import { SharePage } from './pages/SharePage';
import { ROUTES } from '@/constants';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/persona" element={<PersonaSectionLayout />}>
            <Route index element={<PersonaPool />} />
            <Route path="chat" element={<ChatView />} />
            <Route path="chat/history" element={<ChatView />} />
            <Route path="chat/product" element={<ProductPage />} />
            <Route path="chat/:convId" element={<ChatView />} />
            <Route path="management" element={<PersonaEditList />} />
            <Route path="management/new" element={<PersonaEditPage />} />
            <Route path="management/:id" element={<PersonaEditPage />} />
          </Route>
          <Route path={ROUTES.KNOWLEDGE} element={<KnowledgePage />} />
          <Route path="/knowledge/chunks/:id" element={<ChunkPage />} />
        </Route>
        <Route path="/share/:shareId" element={<SharePage />} />
        <Route path="*" element={<Navigate to={ROUTES.PERSONA} replace />} />
      </Routes>
    </BrowserRouter>
  );
}
