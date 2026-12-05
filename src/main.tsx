import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { FinanceService } from './application/services';
import { seedDemo } from './application/demo';
import { DexieRepository } from './infrastructure/dexie';
import './styles.css';

const root = createRoot(document.getElementById('root')!);
// Session-only preference. Each mode has a separate database and owner boundary.
let mode: 'real' | 'demo' = sessionStorage.getItem('finanzas-mode') === 'demo' ? 'demo' : 'real';
let repository: DexieRepository | undefined;
async function start() {
  root.render(
    <div className="boot">
      <span className="brand-mark">F·</span>
      <h1>Finanzas</h1>
      <p>Abriendo tus datos locales…</p>
    </div>,
  );
  try {
    repository?.db.close();
    repository = new DexieRepository(mode);
    await repository.initialize();
    const service = new FinanceService(repository);
    if (mode === 'demo') await seedDemo(service);
    const initial = await service.read();
    root.render(
      <StrictMode>
        <App
          key={mode}
          service={service}
          initial={initial}
          switchMode={() => {
            mode = mode === 'real' ? 'demo' : 'real';
            sessionStorage.setItem('finanzas-mode', mode);
            void start();
          }}
        />
      </StrictMode>,
    );
  } catch {
    root.render(
      <div className="boot">
        <h1>No se pudo abrir el almacenamiento local</h1>
        <p>
          No se modificaron tus datos. Revisa que el navegador permita IndexedDB y tenga espacio
          disponible.
        </p>
        <button className="button primary" onClick={() => void start()}>
          Intentar de nuevo
        </button>
      </div>,
    );
  }
}
void start();
