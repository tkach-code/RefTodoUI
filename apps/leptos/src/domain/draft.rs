use serde_json::{Map, Value, json};

use super::dates::CalendarDate;
use super::todo_item::{Priority, TodoItem};

pub const TITLE_MAX: usize = 200;
pub const DESCRIPTION_MAX: usize = 2000;

#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct Draft {
    pub title: String,
    pub description: String,
    pub priority: Priority,
    pub is_completed: bool,
    pub due_date: String,
}

impl Draft {

    pub fn blank() -> Self {
        Self::default()
    }

    pub fn from_item(item: &TodoItem) -> Self {
        Self {
            title: item.title.clone(),
            description: item.description.clone().unwrap_or_default(),
            priority: item.priority,
            is_completed: item.is_completed,
            due_date: item.due_date.clone().unwrap_or_default(),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Field {
    Title,
    Description,
    Priority,
    DueDate,
    IsCompleted,
}

impl Field {
    pub const ALL: [Field; 5] = [
        Field::Title,
        Field::Description,
        Field::Priority,
        Field::DueDate,
        Field::IsCompleted,
    ];

    pub fn api_key(self) -> &'static str {
        match self {
            Field::Title => "title",
            Field::Description => "description",
            Field::Priority => "priority",
            Field::DueDate => "dueDate",
            Field::IsCompleted => "isCompleted",
        }
    }

    pub fn from_api_key(key: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|field| field.api_key() == key)
    }

    pub fn label(self) -> &'static str {
        match self {
            Field::Title => "Title",
            Field::Description => "Description",
            Field::Priority => "Priority",
            Field::DueDate => "Due date",
            Field::IsCompleted => "Completion",
        }
    }
}

pub type FieldErrors = Vec<(Field, String)>;

pub fn validate_draft(draft: &Draft) -> FieldErrors {
    let mut errors = Vec::new();
    let title = draft.title.trim();
    if title.is_empty() {
        errors.push((Field::Title, "must not be empty".to_owned()));
    } else if title.chars().count() > TITLE_MAX {
        errors.push((Field::Title, format!("must be at most {TITLE_MAX} characters")));
    }
    if draft.description.chars().count() > DESCRIPTION_MAX {
        errors.push((
            Field::Description,
            format!("must be at most {DESCRIPTION_MAX} characters"),
        ));
    }
    if !draft.due_date.is_empty() && CalendarDate::parse(&draft.due_date).is_none() {
        errors.push((Field::DueDate, "must be a valid date".to_owned()));
    }
    errors
}

fn optional(text: &str) -> Option<&str> {
    (!text.is_empty()).then_some(text)
}

pub fn draft_to_create(draft: &Draft) -> Value {
    json!({
        "title": draft.title.trim(),
        "description": optional(&draft.description),
        "priority": draft.priority.as_str(),
        "isCompleted": draft.is_completed,
        "dueDate": optional(&draft.due_date),
    })
}

pub fn draft_to_patch(saved: &TodoItem, draft: &Draft) -> Map<String, Value> {
    let mut patch = Map::new();
    let title = draft.title.trim();
    if title != saved.title {
        patch.insert("title".into(), title.into());
    }
    if draft.description != saved.description.as_deref().unwrap_or("") {
        patch.insert("description".into(), optional(&draft.description).into());
    }
    if draft.priority != saved.priority {
        patch.insert("priority".into(), draft.priority.as_str().into());
    }
    if draft.is_completed != saved.is_completed {
        patch.insert("isCompleted".into(), draft.is_completed.into());
    }
    if draft.due_date != saved.due_date.as_deref().unwrap_or("") {
        patch.insert("dueDate".into(), optional(&draft.due_date).into());
    }
    patch
}

pub fn is_dirty(saved: Option<&TodoItem>, draft: &Draft) -> bool {
    match saved {
        Some(saved) => !draft_to_patch(saved, draft).is_empty(),
        None => *draft != Draft::blank(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::todo_item::sample_item;

    fn draft(title: &str) -> Draft {
        Draft {
            title: title.into(),
            ..Draft::blank()
        }
    }

    fn title_error(title: &str) -> Option<String> {
        validate_draft(&draft(title))
            .into_iter()
            .find(|(f, _)| *f == Field::Title)
            .map(|(_, m)| m)
    }

    #[test]
    fn blank_title_must_not_be_empty() {
        assert_eq!(title_error("   ").as_deref(), Some("must not be empty"));
    }

    #[test]
    fn title_limit_counts_code_points() {
        assert_eq!(title_error(&"a".repeat(200)), None);
        assert!(title_error(&"a".repeat(201)).is_some());

        assert_eq!(title_error(&"😀".repeat(200)), None);
        assert!(title_error(&"😀".repeat(201)).is_some());
    }

    #[test]
    fn title_is_trimmed_for_validation() {
        assert_eq!(title_error(&format!("  {}  ", "a".repeat(200))), None);
    }

    #[test]
    fn description_limit_and_line_breaks() {
        let ok = Draft {
            description: "a".repeat(2000),
            ..draft("t")
        };
        assert!(validate_draft(&ok).is_empty());
        let long = Draft {
            description: "a".repeat(2001),
            ..draft("t")
        };
        assert_eq!(validate_draft(&long)[0].0, Field::Description);
        let lines = Draft {
            description: "one\ntwo\n".into(),
            ..draft("t")
        };
        assert_eq!(draft_to_create(&lines)["description"], "one\ntwo\n");
    }

    #[test]
    fn due_date_must_be_a_real_date() {
        let bad = Draft {
            due_date: "2026-02-30".into(),
            ..draft("t")
        };
        assert_eq!(
            validate_draft(&bad),
            vec![(Field::DueDate, "must be a valid date".to_owned())]
        );
    }

    #[test]
    fn unchanged_draft_patches_nothing() {
        let saved = sample_item();
        let d = Draft::from_item(&saved);
        assert!(draft_to_patch(&saved, &d).is_empty());
        assert!(!is_dirty(Some(&saved), &d));
    }

    #[test]
    fn only_priority_changed() {
        let saved = TodoItem {
            priority: Priority::Low,
            ..sample_item()
        };
        let d = Draft {
            priority: Priority::High,
            ..Draft::from_item(&saved)
        };
        assert_eq!(Value::Object(draft_to_patch(&saved, &d)), json!({ "priority": "high" }));
        assert!(is_dirty(Some(&saved), &d));
    }

    #[test]
    fn cleared_description_and_due_date_are_null() {
        let saved = sample_item();
        let d = Draft {
            description: String::new(),
            ..Draft::from_item(&saved)
        };
        assert_eq!(
            Value::Object(draft_to_patch(&saved, &d)),
            json!({ "description": null })
        );
        let d = Draft {
            due_date: String::new(),
            ..Draft::from_item(&saved)
        };
        assert_eq!(Value::Object(draft_to_patch(&saved, &d)), json!({ "dueDate": null }));
    }

    #[test]
    fn whitespace_around_title_is_no_change() {
        let saved = sample_item();
        let d = Draft {
            title: format!("  {}\t", saved.title),
            ..Draft::from_item(&saved)
        };
        assert!(draft_to_patch(&saved, &d).is_empty());
        assert!(!is_dirty(Some(&saved), &d));
    }

    #[test]
    fn changed_title_is_sent_trimmed() {
        let saved = sample_item();
        let d = Draft {
            title: "  New title ".into(),
            ..Draft::from_item(&saved)
        };
        assert_eq!(
            Value::Object(draft_to_patch(&saved, &d)),
            json!({ "title": "New title" })
        );
    }

    #[test]
    fn blank_draft_creates_with_defaults() {
        assert_eq!(
            draft_to_create(&draft("Buy milk")),
            json!({ "title": "Buy milk", "description": null, "priority": "medium", "isCompleted": false, "dueDate": null })
        );
        assert_eq!(draft_to_create(&draft("  Buy milk "))["title"], "Buy milk");
    }

    #[test]
    fn new_draft_is_dirty_once_changed() {
        assert!(!is_dirty(None, &Draft::blank()));
        assert!(is_dirty(None, &draft("x")));
    }

    #[test]
    fn api_keys_map_to_fields() {
        assert_eq!(Field::from_api_key("dueDate"), Some(Field::DueDate));
        assert_eq!(Field::from_api_key("createdAt"), None);
    }
}
