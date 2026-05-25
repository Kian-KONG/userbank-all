import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { PersonaSectionLayout } from './components/PersonaSectionLayout';
import { PersonaPool } from './pages/PersonaPool';
import { ChatView } from './pages/ChatView';
import { ProductPage } from './pages/ProductPage';
import { PersonaPage } from './pages/PersonaPage';
import { PersonaEditPage } from './pages/PersonaEditPage';
import { KnowledgePage } from './pages/KnowledgePage';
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
            <Route path="edit" element={<PersonaPage />} />
            <Route path="edit/new" element={<PersonaEditPage />} />
            <Route path="edit/:id" element={<PersonaEditPage />} />
          </Route>
          <Route path={ROUTES.KNOWLEDGE} element={<KnowledgePage />} />
        </Route>
        <Route path="*" element={<Navigate to={ROUTES.PERSONA} replace />} />
      </Routes>
    </BrowserRouter>
  );
}
