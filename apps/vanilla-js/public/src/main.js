// @ts-check

import { readAppConfig } from './appConfig.js';
import { BffClient } from './api/bffClient.js';
import { AppController } from './controllers/appController.js';
import { EditorController } from './controllers/editorController.js';
import { NotebookController } from './controllers/notebookController.js';
import { Router } from './controllers/router.js';
import { StaticPageController } from './controllers/staticPageController.js';
import { localToday } from './domain/dates.js';
import { EditorModel } from './models/editorModel.js';
import { TodoStore } from './models/todoStore.js';
import { Announcer } from './views/announcer.js';
import { EditorView } from './views/editorView.js';
import { ListView } from './views/listView.js';
import { NotebookView } from './views/notebookView.js';
import { StaticPageView } from './views/staticPageView.js';
import { UnsavedChangesDialog } from './views/unsavedChangesDialog.js';

const container = document.getElementById('app');
const liveRegion = document.getElementById('announcer');
if (container === null || liveRegion === null) throw new Error('Missing #app or #announcer');

try {
  const config = readAppConfig((window).__CONFIG__);

  const client = new BffClient({ baseUrl: config.bffUrl });
  const store = new TodoStore(client);
  const editor = new EditorModel(client);
  const announcer = new Announcer(liveRegion);
  const router = new Router(window);

  const app = new AppController({
    router,
    container,
    screens: {
      welcome: () => new StaticPageController(new StaticPageView('tpl-welcome'), 'todo. — plain JavaScript'),
      notebook: () => new NotebookController({
        store,
        router,
        view: new NotebookView(),
        list: new ListView(),
        editor: (view) => new EditorController({
          editor,
          view: new EditorView(),
          dialog: new UnsavedChangesDialog(view.unsavedDialog),
          router,
          store,
          announcer,
          window,
        }),
        announcer,
        today: () => localToday(),
        window,
      }),
      notFound: () => new StaticPageController(new StaticPageView('tpl-not-found'), 'Page not found — todo.'),
    },
  });
  app.start();
} catch (error) {
  container.textContent = `The app could not start: ${error instanceof Error ? error.message : String(error)}`;
  throw error;
}
