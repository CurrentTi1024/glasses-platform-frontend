import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './app/App';
import { initializeApi } from './shared/api';
import './app/styles.css';

const root = createRoot(document.getElementById('root')!);
root.render(<main className="startup" role="status">正在連線至管理平台…</main>);
initializeApi().then(({api, mock}) => {
  root.render(<BrowserRouter><App api={api} mock={mock}/></BrowserRouter>);
}).catch(() => {
  root.render(<main className="startup" role="alert">平台設定有誤，請聯繫管理員。</main>);
});
