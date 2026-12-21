import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

// Register unified PWA & Web Push service worker on secure contexts (HTTPS / localhost)
if (typeof window !== 'undefined' && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => console.log('[PWA/Push] ServiceWorker registered with scope:', reg.scope))
      .catch((err) => console.warn('[PWA/Push] ServiceWorker registration warning:', err));
  });
}
