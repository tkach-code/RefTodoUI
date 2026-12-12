use serde::Deserialize;

use crate::domain::{CalendarDate, Show, TodoItem, View};

pub const PAGE_SIZE: u32 = 20;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ViewQuery {
    pub view: View,
    pub show: Show,
    pub page: u32,
    pub today: CalendarDate,
}

impl ViewQuery {

    pub fn to_query_string(&self) -> String {
        format!(
            "view={}&show={}&page={}&pageSize={PAGE_SIZE}&today={}",
            self.view.as_str(),
            self.show.as_str(),
            self.page,
            self.today
        )
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Default)]
pub struct Counts {
    pub total: u32,
    pub completed: u32,
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewPage {
    pub items: Vec<TodoItem>,
    pub page: u32,
    pub page_size: u32,
    pub total_items: u32,
    pub total_pages: u32,
    pub counts: Counts,
}

#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct Meta {

    pub backend: Option<String>,
    pub request_id: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn query_string_names_every_parameter() {
        let query = ViewQuery {
            view: View::Today,
            show: Show::All,
            page: 2,
            today: CalendarDate::parse("2026-12-11").unwrap(),
        };
        assert_eq!(
            query.to_query_string(),
            "view=today&show=all&page=2&pageSize=20&today=2026-12-11"
        );
    }

    #[test]
    fn reads_a_view_page() {
        let json =
            r#"{"items":[],"page":1,"pageSize":20,"totalItems":0,"totalPages":0,"counts":{"total":4,"completed":1}}"#;
        let page: ViewPage = serde_json::from_str(json).unwrap();
        assert_eq!(page.counts, Counts { total: 4, completed: 1 });
        assert_eq!(page.total_pages, 0);
    }
}
