use crate::domain::{Show, View};

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ItemRef {
    New,
    Id(String),
}

#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct NotebookState {
    pub view: View,

    pub show: Show,
    pub page: u32,
    pub item: Option<ItemRef>,
}

impl NotebookState {
    pub fn list(view: View, show: Show, page: u32) -> Self {
        let show = if view == View::All { show } else { Show::All };
        Self {
            view,
            show,
            page: page.max(1),
            item: None,
        }
    }

    pub fn with_item(&self, item: Option<ItemRef>) -> Self {
        Self { item, ..self.clone() }
    }

    pub fn with_list(&self, view: View, show: Show, page: u32) -> Self {
        Self {
            item: self.item.clone(),
            ..Self::list(view, show, page)
        }
    }

    pub fn url(&self) -> String {
        let mut params: Vec<String> = Vec::new();
        let path = match &self.item {
            None => match self.view {
                View::All => "/notebook".to_owned(),
                view => format!("/notebook/{}", view.as_str()),
            },
            Some(item) => {
                if self.view != View::All {
                    params.push(format!("view={}", self.view.as_str()));
                }
                match item {
                    ItemRef::New => "/notebook/items/new".to_owned(),
                    ItemRef::Id(id) => format!("/notebook/items/{}", encode_segment(id)),
                }
            }
        };
        if self.view == View::All && self.show != Show::All {
            params.push(format!("show={}", self.show.as_str()));
        }
        if self.page > 1 {
            params.push(format!("page={}", self.page));
        }
        if params.is_empty() {
            path
        } else {
            format!("{path}?{}", params.join("&"))
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Route {
    Welcome,
    Notebook(NotebookState),
    NotFound,
}

impl Route {

    pub fn parse(path: &str, query: &str) -> Self {
        let path = if path.len() > 1 {
            path.trim_end_matches('/')
        } else {
            path
        };
        let path = if path.is_empty() { "/" } else { path };
        let params = parse_query(query);
        let param = |name: &str| {
            params
                .iter()
                .rev()
                .find(|(key, _)| key == name)
                .map(|(_, value)| value.as_str())
        };
        let page = param("page")
            .and_then(|p| p.parse::<u32>().ok())
            .filter(|p| *p >= 1)
            .unwrap_or(1);
        let show = param("show").and_then(Show::parse).unwrap_or_default();

        let segments: Vec<&str> = path.trim_start_matches('/').split('/').collect();
        match segments.as_slice() {
            [""] => Route::Welcome,
            ["notebook"] => Route::Notebook(NotebookState::list(View::All, show, page)),
            ["notebook", "items", item] if !item.is_empty() => {
                let view = param("view").and_then(View::parse).unwrap_or_default();
                let item = match *item {
                    "new" => ItemRef::New,
                    id => ItemRef::Id(decode(id)),
                };
                Route::Notebook(NotebookState::list(view, show, page).with_item(Some(item)))
            }
            ["notebook", view] => match View::parse(view) {
                Some(View::All) | None => Route::NotFound,
                Some(view) => Route::Notebook(NotebookState::list(view, show, page)),
            },
            _ => Route::NotFound,
        }
    }

    pub fn canonical_url(&self) -> Option<String> {
        match self {
            Route::Welcome => Some("/".to_owned()),
            Route::Notebook(state) => Some(state.url()),
            Route::NotFound => None,
        }
    }
}

fn parse_query(query: &str) -> Vec<(String, String)> {
    query
        .trim_start_matches('?')
        .split('&')
        .filter(|pair| !pair.is_empty())
        .map(|pair| {
            let (key, value) = pair.split_once('=').unwrap_or((pair, ""));
            (decode(key), decode(value))
        })
        .collect()
}

fn decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'%' if i + 2 < bytes.len() => match (hex(bytes[i + 1]), hex(bytes[i + 2])) {
                (Some(high), Some(low)) => {
                    out.push(high << 4 | low);
                    i += 3;
                    continue;
                }
                _ => out.push(b'%'),
            },
            b'+' => out.push(b' '),
            byte => out.push(byte),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex(byte: u8) -> Option<u8> {
    (byte as char).to_digit(16).map(|digit| digit as u8)
}

pub fn encode_segment(text: &str) -> String {
    text.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn route(url: &str) -> Route {
        let (path, query) = url.split_once('?').unwrap_or((url, ""));
        Route::parse(path, query)
    }

    fn canonical(url: &str) -> Option<String> {
        route(url).canonical_url()
    }

    fn state(url: &str) -> NotebookState {
        match route(url) {
            Route::Notebook(state) => state,
            other => panic!("{url} is {other:?}"),
        }
    }

    #[test]
    fn welcome_and_not_found() {
        assert_eq!(route("/"), Route::Welcome);
        assert_eq!(route("/nope"), Route::NotFound);
        assert_eq!(route("/notebook/all"), Route::NotFound);
        assert_eq!(route("/notebook/items"), Route::NotFound);
        assert_eq!(route("/notebook/items/a/b"), Route::NotFound);
        assert_eq!(canonical("/nope"), None);
    }

    #[test]
    fn views_subfilter_and_page_come_from_the_url() {
        assert_eq!(state("/notebook"), NotebookState::list(View::All, Show::All, 1));
        assert_eq!(
            state("/notebook/upcoming?page=3"),
            NotebookState::list(View::Upcoming, Show::All, 3)
        );
        assert_eq!(
            state("/notebook?show=todo&page=2"),
            NotebookState::list(View::All, Show::Todo, 2)
        );
    }

    #[test]
    fn the_open_todo_item_comes_from_the_url() {
        let s = state("/notebook/items/01a0f67a?view=today&page=2");
        assert_eq!(s.item, Some(ItemRef::Id("01a0f67a".into())));
        assert_eq!((s.view, s.page), (View::Today, 2));
        assert_eq!(state("/notebook/items/new").item, Some(ItemRef::New));
    }

    #[test]
    fn canonical_urls_leave_out_defaults() {
        assert_eq!(canonical("/notebook?show=all&page=1").as_deref(), Some("/notebook"));
        assert_eq!(canonical("/notebook/").as_deref(), Some("/notebook"));
        assert_eq!(canonical("/notebook/today/?page=1").as_deref(), Some("/notebook/today"));
        assert_eq!(
            canonical("/notebook/items/new?view=all").as_deref(),
            Some("/notebook/items/new")
        );
        assert_eq!(
            canonical("/notebook?page=2&show=finished").as_deref(),
            Some("/notebook?show=finished&page=2")
        );
    }

    #[test]
    fn invalid_values_fall_back_to_defaults() {
        assert_eq!(canonical("/notebook?page=0").as_deref(), Some("/notebook"));
        assert_eq!(canonical("/notebook?page=abc&show=nope").as_deref(), Some("/notebook"));
        assert_eq!(
            canonical("/notebook/items/x?view=bogus").as_deref(),
            Some("/notebook/items/x")
        );
    }

    #[test]
    fn the_subfilter_belongs_to_the_all_view_only() {
        assert_eq!(
            canonical("/notebook/completed?show=todo").as_deref(),
            Some("/notebook/completed")
        );
        assert_eq!(
            canonical("/notebook/items/x?view=today&show=todo").as_deref(),
            Some("/notebook/items/x?view=today")
        );
    }

    #[test]
    fn editor_urls_keep_the_list_position() {
        let list = NotebookState::list(View::All, Show::Todo, 2);
        let open = list.with_item(Some(ItemRef::Id("abc".into())));
        assert_eq!(open.url(), "/notebook/items/abc?show=todo&page=2");
        assert_eq!(
            open.with_list(View::Today, Show::Todo, 1).url(),
            "/notebook/items/abc?view=today"
        );
        assert_eq!(open.with_item(None).url(), "/notebook?show=todo&page=2");
    }

    #[test]
    fn ids_are_opaque_and_round_trip() {
        let odd = "a b/c%d";
        let url = NotebookState::list(View::All, Show::All, 1)
            .with_item(Some(ItemRef::Id(odd.into())))
            .url();
        assert_eq!(url, "/notebook/items/a%20b%2Fc%25d");

        assert_eq!(state(&url).item, Some(ItemRef::Id(odd.into())));
        assert_eq!(
            state("/notebook/items/%E2%9C%93%zz").item,
            Some(ItemRef::Id("✓%zz".into()))
        );
    }
}
