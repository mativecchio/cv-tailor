import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { dependencies } from './dependencies';
import './sidepanel.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App deps={dependencies} />
  </StrictMode>,
);
