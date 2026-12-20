import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { configureAuth } from './config/authConfig';
import { AuthProvider } from './context/AuthContext';
import App from './App.jsx';

configureAuth();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
);
