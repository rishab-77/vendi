import {createRoot} from 'react-dom/client';
import {Showcase} from './Showcase';

const root = createRoot(document.getElementById('root')!);
const workspaceRoutes = ['#login','#projects','#session','#reviews','#settings'];
const workspace = import.meta.env.DEV && workspaceRoutes.includes(location.hash);
if (workspace) {
  window.addEventListener('hashchange', () => {
    if (!workspaceRoutes.includes(location.hash)) location.reload();
  });
  import('./main').then(({App}) => root.render(<App/>));
} else {
  root.render(<Showcase local={import.meta.env.DEV}/>);
}
