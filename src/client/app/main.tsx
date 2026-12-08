import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import '../index.css';
import { App } from './App';
import { readAppConfig } from './config';

const config = readAppConfig(import.meta.env);
document.title = config.name;

const rootElement = document.getElementById('root');
if (rootElement === null) {
  throw new Error('Missing #root element');
}
createRoot(rootElement).render(
  <StrictMode>
    <BrowserRouter>
      <App appName={config.name} defaultThemeId={config.defaultTheme} />
    </BrowserRouter>
  </StrictMode>,
);
