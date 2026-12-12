use serde::{Deserialize, Serialize};

use super::dates::CalendarDate;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Priority {
    Low,
    #[default]
    Medium,
    High,
}

impl Priority {
    pub const ALL: [Priority; 3] = [Priority::Low, Priority::Medium, Priority::High];

    pub fn as_str(self) -> &'static str {
        match self {
            Priority::Low => "low",
            Priority::Medium => "medium",
            Priority::High => "high",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Priority::Low => "Low",
            Priority::Medium => "Medium",
            Priority::High => "High",
        }
    }

    pub fn label_ja(self) -> &'static str {
        match self {
            Priority::Low => "低",
            Priority::Medium => "中",
            Priority::High => "高",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TodoItem {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub priority: Priority,
    pub is_completed: bool,
    pub due_date: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DueLabel {
    Overdue,
    Today,
    None,
}

pub fn due_label(item: &TodoItem, today: CalendarDate) -> DueLabel {
    if item.is_completed {
        return DueLabel::None;
    }
    match item.due_date.as_deref().and_then(CalendarDate::parse) {
        Some(due) if due < today => DueLabel::Overdue,
        Some(due) if due == today => DueLabel::Today,
        _ => DueLabel::None,
    }
}

pub fn short_id(id: &str) -> String {
    let short: String = id.chars().take(8).collect();
    if short.len() < id.len() {
        format!("{short}…")
    } else {
        short
    }
}

#[cfg(test)]
pub(crate) fn sample_item() -> TodoItem {
    TodoItem {
        id: "01a0f67a-3800-7287-b4be-8dc448864fa5".into(),
        title: "Review API changes".into(),
        description: Some("Check the endpoints.".into()),
        priority: Priority::High,
        is_completed: false,
        due_date: Some("2026-12-11".into()),
        created_at: "2026-12-01T08:00:00.000Z".into(),
        updated_at: "2026-12-01T08:00:00.000Z".into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn today() -> CalendarDate {
        CalendarDate::parse("2026-12-11").unwrap()
    }

    fn due(date: Option<&str>, completed: bool) -> DueLabel {
        let item = TodoItem {
            due_date: date.map(Into::into),
            is_completed: completed,
            ..sample_item()
        };
        due_label(&item, today())
    }

    #[test]
    fn due_label_cases() {
        assert_eq!(due(Some("2026-12-10"), false), DueLabel::Overdue);
        assert_eq!(due(Some("2026-12-11"), false), DueLabel::Today);
        assert_eq!(due(Some("2026-12-12"), false), DueLabel::None);
        assert_eq!(due(None, false), DueLabel::None);
        assert_eq!(due(Some("2026-12-10"), true), DueLabel::None);
    }

    #[test]
    fn reads_the_contract_json() {
        let json = r#"{"id":"01a0f67a-3800-7287-b4be-8dc448864fa5","title":"Buy groceries",
            "description":null,"priority":"low","isCompleted":true,"dueDate":"2026-10-04",
            "createdAt":"2026-10-01T08:00:00.000Z","updatedAt":"2026-10-02T10:00:00.000Z"}"#;
        let item: TodoItem = serde_json::from_str(json).unwrap();
        assert_eq!(item.priority, Priority::Low);
        assert!(item.is_completed);
        assert_eq!(item.description, None);
        assert_eq!(item.due_date.as_deref(), Some("2026-10-04"));
    }

    #[test]
    fn short_id_keeps_eight_characters() {
        assert_eq!(short_id("01a0f67a-3800-7287"), "01a0f67a…");
        assert_eq!(short_id("abc"), "abc");
    }
}
