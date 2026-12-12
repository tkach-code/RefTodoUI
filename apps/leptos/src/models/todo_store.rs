use std::collections::HashMap;

use crate::api::{ApiError, Meta, ViewPage, ViewQuery};
use crate::domain::TodoItem;

#[derive(Clone, Debug, PartialEq)]
pub enum ListStatus {
    Idle,
    Loading,
    Loaded,
    Failed(ApiError),
}

#[derive(Clone, Debug, PartialEq)]
pub struct CompletionFailure {
    pub title: String,
    pub error: ApiError,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LoadRequest {
    pub token: u64,
    pub query: ViewQuery,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct TodoStore {
    query: Option<ViewQuery>,

    page: Option<(ViewQuery, ViewPage)>,
    status: Option<ListStatus>,
    latest: u64,

    pending: HashMap<String, bool>,
    backend: Option<String>,
    completion_failure: Option<CompletionFailure>,
}

impl TodoStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn query(&self) -> Option<ViewQuery> {
        self.query
    }

    pub fn status(&self) -> ListStatus {
        self.status.clone().unwrap_or(ListStatus::Idle)
    }

    pub fn page(&self) -> Option<&ViewPage> {
        match (&self.page, self.query) {
            (Some((query, page)), Some(current)) if *query == current => Some(page),
            _ => None,
        }
    }

    pub fn backend(&self) -> Option<&str> {
        self.backend.as_deref()
    }

    pub fn completion_failure(&self) -> Option<&CompletionFailure> {
        self.completion_failure.as_ref()
    }

    pub fn load(&mut self, query: ViewQuery) -> LoadRequest {
        if self.query != Some(query) {
            self.completion_failure = None;
        }
        self.query = Some(query);
        self.latest += 1;
        self.status = Some(ListStatus::Loading);
        LoadRequest {
            token: self.latest,
            query,
        }
    }

    pub fn refresh(&mut self) -> Option<LoadRequest> {
        let query = self.query?;
        self.latest += 1;
        self.status = Some(ListStatus::Loading);
        Some(LoadRequest {
            token: self.latest,
            query,
        })
    }

    pub fn finish_load(&mut self, token: u64, result: Result<(ViewPage, Meta), ApiError>) -> bool {
        if token != self.latest {
            return false;
        }
        let Some(query) = self.query else { return false };
        match result {
            Ok((page, meta)) => {
                self.record_backend(&meta);
                self.page = Some((query, page));
                self.status = Some(ListStatus::Loaded);
            }
            Err(error) => self.status = Some(ListStatus::Failed(error)),
        }
        true
    }

    pub fn record_backend(&mut self, meta: &Meta) {
        if let Some(backend) = &meta.backend {
            self.backend = Some(backend.clone());
        }
    }

    pub fn page_to_redirect_to(&self) -> Option<u32> {
        let query = self.query?;
        if self.status() != ListStatus::Loaded {
            return None;
        }
        let page = self.page()?;
        (page.items.is_empty() && page.total_pages > 0 && query.page > page.total_pages).then_some(page.total_pages)
    }

    pub fn item(&self, id: &str) -> Option<&TodoItem> {
        self.page()?.items.iter().find(|item| item.id == id)
    }

    pub fn index_of(&self, id: &str) -> Option<usize> {
        self.page()?.items.iter().position(|item| item.id == id)
    }

    pub fn is_completed(&self, item: &TodoItem) -> bool {
        self.pending.get(&item.id).copied().unwrap_or(item.is_completed)
    }

    pub fn is_pending(&self, id: &str) -> bool {
        self.pending.contains_key(id)
    }

    pub fn begin_toggle(&mut self, id: &str) -> Option<bool> {
        if self.is_pending(id) {
            return None;
        }
        let value = !self.item(id)?.is_completed;
        self.pending.insert(id.to_owned(), value);
        self.completion_failure = None;
        Some(value)
    }

    pub fn finish_toggle(&mut self, id: &str, result: Result<(TodoItem, Meta), ApiError>) {
        self.pending.remove(id);
        match result {
            Ok((item, meta)) => {
                self.record_backend(&meta);
                if let Some((_, page)) = &mut self.page
                    && let Some(row) = page.items.iter_mut().find(|row| row.id == id)
                {
                    *row = item;
                }
            }
            Err(error) => {
                let title = self.item(id).map(|item| item.title.clone()).unwrap_or_default();
                self.completion_failure = Some(CompletionFailure { title, error });
            }
        }
    }

    pub fn dismiss_completion_failure(&mut self) {
        self.completion_failure = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::api::Counts;
    use crate::domain::todo_item::sample_item;
    use crate::domain::{CalendarDate, Show, View};

    fn query(page: u32) -> ViewQuery {
        ViewQuery {
            view: View::All,
            show: Show::All,
            page,
            today: CalendarDate::parse("2026-12-11").unwrap(),
        }
    }

    fn item(id: &str, completed: bool) -> TodoItem {
        TodoItem {
            id: id.into(),
            title: format!("Item {id}"),
            is_completed: completed,
            ..sample_item()
        }
    }

    fn page(items: Vec<TodoItem>, page: u32, total_pages: u32) -> ViewPage {
        let total = items.len() as u32;
        ViewPage {
            items,
            page,
            page_size: 20,
            total_items: total,
            total_pages,
            counts: Counts { total, completed: 0 },
        }
    }

    fn meta(backend: &str) -> Meta {
        Meta {
            backend: Some(backend.into()),
            request_id: "r".into(),
        }
    }

    fn error(status: u16) -> ApiError {
        ApiError::from_response(status, "", None, "r".into())
    }

    fn loaded(items: Vec<TodoItem>) -> TodoStore {
        let mut store = TodoStore::new();
        let request = store.load(query(1));
        store.finish_load(request.token, Ok((page(items, 1, 1), meta("go"))));
        store
    }

    #[test]
    fn load_states() {
        let mut store = TodoStore::new();
        assert_eq!(store.status(), ListStatus::Idle);
        let request = store.load(query(1));
        assert_eq!(store.status(), ListStatus::Loading);
        assert!(store.page().is_none());
        assert!(store.finish_load(request.token, Ok((page(vec![item("a", false)], 1, 1), meta("go")))));
        assert_eq!(store.status(), ListStatus::Loaded);
        assert_eq!(store.page().unwrap().items.len(), 1);
        assert_eq!(store.backend(), Some("go"));
    }

    #[test]
    fn a_failed_load_is_not_an_empty_list() {
        let mut store = TodoStore::new();
        let request = store.load(query(1));
        store.finish_load(request.token, Err(error(503)));
        assert!(matches!(store.status(), ListStatus::Failed(e) if e.status == 503));
    }

    #[test]
    fn an_older_response_never_replaces_a_newer_one() {
        let mut store = TodoStore::new();
        let first = store.load(query(1));
        let second = store.load(query(2));
        assert!(store.finish_load(second.token, Ok((page(vec![item("b", false)], 2, 2), meta("rust")))));
        assert!(!store.finish_load(first.token, Ok((page(vec![item("a", false)], 1, 2), meta("go")))));
        assert_eq!(store.page().unwrap().items[0].id, "b");
        assert_eq!(store.backend(), Some("rust"));
    }

    #[test]
    fn another_query_hides_the_previous_page_but_a_refresh_keeps_it() {
        let mut store = loaded(vec![item("a", false)]);
        store.refresh().unwrap();
        assert_eq!(store.page().unwrap().items[0].id, "a");
        store.load(query(2));
        assert!(store.page().is_none());
    }

    #[test]
    fn a_page_past_the_end_redirects_to_the_last_page() {
        let mut store = TodoStore::new();
        let request = store.load(query(3));
        store.finish_load(request.token, Ok((page(vec![], 3, 2), meta("go"))));
        assert_eq!(store.page_to_redirect_to(), Some(2));
        let request = store.load(query(1));
        store.finish_load(request.token, Ok((page(vec![], 1, 0), meta("go"))));
        assert_eq!(store.page_to_redirect_to(), None);
    }

    #[test]
    fn completion_is_optimistic_and_ignores_duplicate_clicks() {
        let mut store = loaded(vec![item("a", false)]);
        assert_eq!(store.begin_toggle("a"), Some(true));
        let row = store.item("a").unwrap().clone();
        assert!(store.is_completed(&row));
        assert!(store.is_pending("a"));
        assert_eq!(store.begin_toggle("a"), None);
        store.finish_toggle("a", Ok((item("a", true), meta("node"))));
        assert!(!store.is_pending("a"));
        assert!(store.item("a").unwrap().is_completed);
        assert_eq!(store.index_of("a"), Some(0));
        assert_eq!(store.backend(), Some("node"));
    }

    #[test]
    fn a_failed_completion_rolls_back_and_stays_on_the_list() {
        let mut store = loaded(vec![item("a", false)]);
        store.begin_toggle("a");
        store.finish_toggle("a", Err(error(503)));
        let row = store.item("a").unwrap().clone();
        assert!(!store.is_completed(&row));
        let failure = store.completion_failure().unwrap();
        assert_eq!(failure.title, "Item a");
        store.refresh();
        assert!(
            store.completion_failure().is_some(),
            "a refresh of the same list keeps the notice"
        );
        store.load(query(2));
        assert!(store.completion_failure().is_none(), "another list clears it");
    }

    #[test]
    fn reopening_a_completed_item() {
        let mut store = loaded(vec![item("a", true)]);
        assert_eq!(store.begin_toggle("a"), Some(false));
        assert_eq!(store.begin_toggle("missing"), None);
    }
}
