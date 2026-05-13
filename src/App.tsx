import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ChatPage } from './pages/ChatPage';
import { PersonaPage } from './pages/PersonaPage';
import { PersonaEditPage } from './pages/PersonaEditPage';
import { ProductPage } from './pages/ProductPage';
import { KnowledgePage } from './pages/KnowledgePage';
import { ROUTES } from '@/constants';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path={ROUTES.CHAT} element={<ChatPage />} />
          <Route path={ROUTES.PERSONA} element={<PersonaPage />} />
          <Route path={ROUTES.PERSONA_NEW} element={<PersonaEditPage />} />
          <Route path={ROUTES.PERSONA_EDIT} element={<PersonaEditPage />} />
          <Route path={ROUTES.PRODUCT} element={<ProductPage />} />
          <Route path={ROUTES.KNOWLEDGE} element={<KnowledgePage />} />
        </Route>
        <Route path="*" element={<Navigate to={ROUTES.CHAT} replace />} />
      </Routes>
    </BrowserRouter>
  );
}
