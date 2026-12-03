import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { startPortfolioAnalytics } from './portfolioAnalytics';
import './styles.css';

startPortfolioAnalytics('twin');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
