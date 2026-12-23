# How the plain JavaScript todo app works

Vanilla JS demo

## Part 1 — Why plain JavaScript

ToDo app written in plain JavaScript. No React, no Vue, no jQuery, no build step, and zero runtime dependencies. The browser loads our source files exactly as we wrote them.
No framework magic, all by hands.

```mermaid
flowchart LR
  Files["HTML + CSS + JavaScript"] --> Browser["Browser runs the files"]
  Browser --> UI["Todo UI"]
```

## Part 2 — The big picture

The app itself is just static files: one HTML page, one CSS file and 25 JavaScript modules.
Nginx serves them from a small Docker container.
In total, that is 28 kilobytes of JavaScript, gzipped.

```mermaid
flowchart LR
  Docker["Docker container"] --> Nginx["Nginx"]
  Nginx -->|serves| Files["HTML + CSS + 25 JS modules"]
  Files --> Browser["Browser"]
```

## Part 3 — MVC mapped onto layers

src/
  domain/       pure rules
  api/          BffClient
  models/       TodoStore
  views/        DOM from template
  controllers/  router, one controller per screen, presenters
  main.js       composition root

```mermaid
flowchart LR
  User --> View["View: displays UI"]
  View -->|user action| Controller
  Controller --> Model["Model: app state"]
  Model --> Api["BffClient"]
  Api --> BFF
  Model -->|state change| Controller
  Controller -->|render| View
```

## Part 4 — One click, end to end

Let me make that concrete with one click: ticking a checkbox to complete a todo item.

1. The list view hears the browser's change event and dispatches "toggle-completed" with the id and the new value. It does nothing else.
2. The notebook controller calls `store.toggleCompleted`. Before any network call, the store puts the new value in a "pending" map and emits change. The presenter sees it, and the row flips and is struck through at once. That is optimistic UI.
3. While the request is pending, the checkbox gets `aria-disabled`, not `disabled`. A disabled element loses keyboard focus; `aria-disabled` keeps it, and we simply cancel further clicks. So a double click can never send two requests.
4. The client sends a PATCH with the content type `application/merge-patch+json` and one field: `isCompleted: true`. Only what changed. We never use PUT.
5. On success, the store swaps in the item the server returned, in the same position. Then it reloads the page and the counts, because the server decides the order, not us. If that page is now empty, we step back a page. On failure, the pending value is dropped, and the checkbox snaps back. The error stays on screen as a notice with the request id, and focus stays on the checkbox.

The view never knew about HTTP. The store never knew about the DOM. The controller just connected them. That separation is what made each step easy to test.

```mermaid
flowchart LR
  Click["Tick checkbox"] --> View["View sends event"]
  View --> Controller --> Store["Store updates immediately"]
  Store -->|show pending change| View
  Store -->|PATCH| BFF["BFF / API"]
  BFF -->|success| Store
  BFF -->|failure| Store
  Store -->|show saved value or revert| View
```

## Part 5 — The hard parts plain JavaScript makes you solve

```js
async load(query) {
  const sequence = ++this.#sequence;
  this.#inFlight?.abort();
  const controller = new AbortController();
  this.#inFlight = controller;
  try {
    const result = await this.#client.getView(query, { signal: controller.signal });
    if (sequence !== this.#sequence) return;
    this.#page = result.data;
```

Here are five problems a framework usually hides, and how we solved them by hand.

Stale responses: You click “Next” several times, and an older request finishes last. Without a check, its outdated results might replace the newest ones. The code cancels old requests and ignores late answers.

Routing: The URL should reflect what you’re looking at—such as the page, filter, or open item—so refresh, browser Back, and shared links work. The code handles those URL changes itself.

Unsaved changes: If you try to leave an editor with changes you haven’t saved, the app should ask whether to save, discard, or stay. The tricky part is handling this correctly even when you use the browser’s Back button.

Updating the list efficiently: When one row changes, the app should update that row without rebuilding the whole list. Keeping rows in place also helps preserve keyboard focus. Frameworks often provide tools for this, but the developer still needs to use them correctly.

Focus and accessibility: After an action, keyboard and screen-reader users need to know where they are and what changed. For example, after deleting a row, focus should move somewhere sensible—not vanish.

```mermaid
flowchart LR
  A["Old network reply"] -->|cancel or ignore| A2["Keep newest data"]
  B["Go to another screen"] -->|URL and history| B2["Show the right screen"]
  C["Leave unsaved edits"] -->|ask first| C2["Save, discard, or stay"]
  D["Update a todo row"] -->|reuse its DOM row| D2["Keep list and focus steady"]
  E["Finish an action"] -->|move focus and announce| E2["Keep everyone oriented"]
```

## Part 6 — Views

In index.html, the page defines reusable chunks of HTML using 'template', such as tpl-notebook, tpl-list, and tpl-editor. A template is like a blueprint: it sits in the HTML but isn’t displayed until the JavaScript copies it.

The helper in template.js finds a template by ID and clones its markup. For example, NotebookView clones tpl-notebook, then fills in the links and other changing content.

The flow is roughly:

- main.js starts the app and creates its controllers and views.
- A view clones the relevant HTML template.
- The controller gives the view the current data to display.
- The view updates the HTML—text, links, and visibility—and the browser displays it.

So: HTML templates define the structure; JavaScript fills them with data and handles interactions; CSS styles the result. The templates are regular HTML, while the render() methods in the views do the updates.

```mermaid
flowchart LR
  Template["HTML template"] -->|clone| View["JavaScript view"]
  Data["Current screen data"] -->|fill text, links, visibility| View
  View --> DOM["Browser displays the UI"]
  CSS["CSS styles"] --> DOM
```

## Part 7 — Navigation

Hand written router in router.js

- The router catches the click and updates the address bar without reloading the whole page.
- The router reads the URL to figure out what you want: for example, /notebook/today means “show today’s todos.”
- It tells the app, and the app updates the screen. The controller loads the right data and the view displays it.
- The URL is saved in browser history, so Back and Forward work. You can also refresh, bookmark, or share a URL and return to that view.

```mermaid
flowchart LR
  Click["Click an app link"] --> Router["Router updates URL"]
  Back["Back or Forward"] --> Router
  Router --> Route["Match URL to a screen"]
  Route --> Controller["Controller loads data"]
  Controller --> View["View updates screen"]
```

## Part 8 — Network

bffClient.js, the app uses the browser’s built-in fetch() to send HTTP requests to the BFF.

```mermaid
flowchart LR
  UI["App UI"] --> Client["BffClient uses fetch"]
  Client -->|HTTP request| BFF
  BFF -->|API key added| API["Todo API"]
  API --> BFF
  BFF -->|JSON response| Client
  Client --> Store["Store updates app data"]
  Store --> UI
```
