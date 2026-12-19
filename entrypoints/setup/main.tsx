import { createRoot } from 'react-dom/client';
import { App } from './App';
import '../form/form.css';
import '../options/options.css';
import './setup.css';

createRoot(document.getElementById('root')!).render(<App />);
