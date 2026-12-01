import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { ensureSeeded } from './db/db';
import { App } from './ui/App';
import './ui/styles.css';

registerSW({ immediate: true });

// Ask the browser to keep our data even under storage pressure.
navigator.storage?.persist?.().catch(() => undefined);

ensureSeeded().then(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
});
