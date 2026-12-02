import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource/silkscreen/400.css';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/montserrat/800.css';
import '@fontsource/montserrat/900.css';
import '@fontsource/poppins/600.css';
import '@fontsource/poppins/700.css';
import '@fontsource/poppins/800.css';
import '@fontsource/poppins/900.css';
import '@fontsource/anton';
import '@fontsource/bebas-neue';
import '@fontsource/permanent-marker';
import './index.css';
import './lib/theme';
import App from './App';

if (import.meta.env.DEV) {
  // Console helpers for testing: await __lv.loadFixture()
  void Promise.all([import('./dev/fixture'), import('./lib/importer'), import('./lib/store')]).then(([fx, imp, st]) => {
    Object.assign(window, {
      __lv: { store: st.useStore, loadFixture: async (s?: number) => imp.importFiles([await fx.makeFixture(s)]) },
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
