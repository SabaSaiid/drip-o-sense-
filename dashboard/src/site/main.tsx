import { createRoot } from 'react-dom/client';
import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';
import '@fontsource-variable/rubik';
import '../index.css';
import './site.css';
import Landing from './Landing.tsx';

createRoot(document.getElementById('root')!).render(<Theme theme={neutralTheme} mode="light"><Landing /></Theme>);
