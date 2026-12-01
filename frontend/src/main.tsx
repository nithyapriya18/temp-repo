import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyTheme, savedTheme } from './api';
import './styles.css';

applyTheme(savedTheme());
createRoot(document.getElementById('root')!).render(<App />);
