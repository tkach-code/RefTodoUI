use std::collections::{BTreeMap, HashSet};

use serde_json::{Map, Value};

use crate::api::{ApiError, ErrorKind};
use crate::domain::{Draft, Field, FieldErrors, TodoItem, draft_to_create, draft_to_patch, is_dirty, validate_draft};
use crate::routes::ItemRef;

#[derive(Clone, Debug, PartialEq)]
pub enum EditorLoad {
    Loading,
    Ready,

    Missing,
    Failed(ApiError),
}

#[derive(Clone, Debug, PartialEq)]
pub enum DeleteState {
    Closed,
    Confirming,
    Deleting,
    Failed(ApiError),
}

#[derive(Clone, Debug, PartialEq)]
pub enum SaveRequest {
    Create(Value),
    Patch(String, Map<String, Value>),
}

#[derive(Clone, Debug, PartialEq)]
pub enum SaveOutcome {
    Created(String),
    Updated,
    Failed,

    Ignored,
}

#[derive(Clone, Debug, PartialEq)]
pub struct EditorModel {
    target: Option<ItemRef>,
    load: EditorLoad,
    load_token: u64,
    saved: Option<TodoItem>,
    draft: Draft,
    touched: HashSet<Field>,
    show_all_errors: bool,
    saving: Option<u64>,
    save_error: Option<ApiError>,
    delete: DeleteState,
}

impl Default for EditorModel {
    fn default() -> Self {
        Self {
            target: None,
            load: EditorLoad::Ready,
            load_token: 0,
            saved: None,
            draft: Draft::blank(),
            touched: HashSet::new(),
            show_all_errors: false,
            saving: None,
            save_error: None,
            delete: DeleteState::Closed,
        }
    }
}

impl EditorModel {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn target(&self) -> Option<&ItemRef> {
        self.target.as_ref()
    }

    pub fn open_id(&self) -> Option<&str> {
        match &self.target {
            Some(ItemRef::Id(id)) => Some(id),
            _ => None,
        }
    }

    pub fn load_state(&self) -> &EditorLoad {
        &self.load
    }

    pub fn saved(&self) -> Option<&TodoItem> {
        self.saved.as_ref()
    }

    pub fn draft(&self) -> &Draft {
        &self.draft
    }

    pub fn is_saving(&self) -> bool {
        self.saving.is_some()
    }

    pub fn save_error(&self) -> Option<&ApiError> {
        self.save_error.as_ref()
    }

    pub fn delete_state(&self) -> &DeleteState {
        &self.delete
    }

    pub fn is_new(&self) -> bool {
        matches!(self.target, Some(ItemRef::New))
    }

    pub fn open(&mut self, target: ItemRef) -> Option<u64> {
        let load = matches!(target, ItemRef::Id(_));
        *self = Self {
            load_token: self.load_token + 1,
            target: Some(target),
            ..Self::default()
        };
        if load {
            self.load = EditorLoad::Loading;
            Some(self.load_token)
        } else {
            None
        }
    }

    pub fn close(&mut self) {
        *self = Self {
            load_token: self.load_token + 1,
            ..Self::default()
        };
    }

    pub fn finish_load(&mut self, token: u64, result: Result<TodoItem, ApiError>) {
        if token != self.load_token || self.load != EditorLoad::Loading {
            return;
        }
        match result {
            Ok(item) => {
                self.draft = Draft::from_item(&item);
                self.saved = Some(item);
                self.load = EditorLoad::Ready;
            }
            Err(error) if error.kind == ErrorKind::NotFound => self.load = EditorLoad::Missing,
            Err(error) => self.load = EditorLoad::Failed(error),
        }
    }

    pub fn retry_load(&mut self) -> Option<(u64, String)> {
        let id = self.open_id()?.to_owned();
        self.load_token += 1;
        self.load = EditorLoad::Loading;
        Some((self.load_token, id))
    }

    pub fn is_dirty(&self) -> bool {
        self.load == EditorLoad::Ready && self.target.is_some() && is_dirty(self.saved.as_ref(), &self.draft)
    }

    pub fn is_valid(&self) -> bool {
        validate_draft(&self.draft).is_empty()
    }

    pub fn can_save(&self) -> bool {
        !self.is_saving() && self.is_dirty() && self.is_valid()
    }

    pub fn edit(&mut self, field: Field, change: impl FnOnce(&mut Draft)) {
        change(&mut self.draft);
        self.touched.insert(field);
        if let Some(error) = &mut self.save_error {
            error.field_errors.remove(field.api_key());
        }
    }

    pub fn visible_errors(&self) -> FieldErrors {
        let mut errors: BTreeMap<Field, String> = validate_draft(&self.draft)
            .into_iter()
            .filter(|(field, _)| self.show_all_errors || self.touched.contains(field))
            .collect();
        if let Some(error) = &self.save_error {
            for (key, message) in &error.field_errors {
                if let Some(field) = Field::from_api_key(key) {
                    errors.entry(field).or_insert_with(|| message.clone());
                }
            }
        }
        errors.into_iter().collect()
    }

    pub fn unknown_field_errors(&self) -> Vec<(String, String)> {
        let Some(error) = &self.save_error else {
            return Vec::new();
        };
        error
            .field_errors
            .iter()
            .filter(|(key, _)| Field::from_api_key(key).is_none())
            .map(|(key, message)| (key.clone(), message.clone()))
            .collect()
    }

    pub fn first_invalid_field(&self) -> Option<Field> {
        self.visible_errors().first().map(|(field, _)| *field)
    }

    pub fn begin_save(&mut self) -> Option<SaveRequest> {
        if !self.is_valid() {
            self.show_all_errors = true;
            return None;
        }
        if !self.can_save() {
            return None;
        }
        let request = match &self.saved {
            Some(saved) => SaveRequest::Patch(saved.id.clone(), draft_to_patch(saved, &self.draft)),
            None => SaveRequest::Create(draft_to_create(&self.draft)),
        };
        self.saving = Some(self.load_token);
        Some(request)
    }

    pub fn begin_save_as_new(&mut self) -> Option<SaveRequest> {
        if self.is_saving() || !self.is_valid() {
            return None;
        }
        self.saving = Some(self.load_token);
        Some(SaveRequest::Create(draft_to_create(&self.draft)))
    }

    pub fn finish_save(&mut self, result: Result<TodoItem, ApiError>) -> SaveOutcome {
        if self.saving.take() != Some(self.load_token) {
            return SaveOutcome::Ignored;
        }
        match result {
            Ok(item) => {
                let created = self.saved.as_ref().is_none_or(|saved| saved.id != item.id);
                let id = item.id.clone();
                self.target = Some(ItemRef::Id(id.clone()));
                self.saved = Some(item);
                self.save_error = None;
                self.touched.clear();
                self.show_all_errors = false;
                if created {
                    SaveOutcome::Created(id)
                } else {
                    SaveOutcome::Updated
                }
            }
            Err(error) => {
                self.show_all_errors = error.kind == ErrorKind::Validation;
                self.save_error = Some(error);
                SaveOutcome::Failed
            }
        }
    }

    pub fn discard(&mut self) {
        self.draft = self.saved.as_ref().map(Draft::from_item).unwrap_or_default();
        self.touched.clear();
        self.show_all_errors = false;
        self.save_error = None;
    }

    pub fn sync(&mut self, item: &TodoItem) {
        if self.open_id() == Some(item.id.as_str()) && self.load == EditorLoad::Ready && !self.is_dirty() {
            self.draft = Draft::from_item(item);
            self.saved = Some(item.clone());
        }
    }

    pub fn ask_delete(&mut self) {
        if self.saved.is_some() && !self.is_saving() {
            self.delete = DeleteState::Confirming;
        }
    }

    pub fn cancel_delete(&mut self) {
        if self.delete != DeleteState::Deleting {
            self.delete = DeleteState::Closed;
        }
    }

    pub fn begin_delete(&mut self) -> Option<String> {
        if !matches!(self.delete, DeleteState::Confirming | DeleteState::Failed(_)) {
            return None;
        }
        self.delete = DeleteState::Deleting;
        self.saved.as_ref().map(|saved| saved.id.clone())
    }

    pub fn finish_delete(&mut self, result: Result<(), ApiError>) -> bool {
        match result {
            Ok(()) => true,
            Err(error) if error.kind == ErrorKind::NotFound => true,
            Err(error) => {
                self.delete = DeleteState::Failed(error);
                false
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::Priority;
    use crate::domain::todo_item::sample_item;
    use serde_json::json;

    fn error(status: u16, body: &str) -> ApiError {
        ApiError::from_response(status, body, None, "r".into())
    }

    fn opened(item: TodoItem) -> EditorModel {
        let mut editor = EditorModel::new();
        let token = editor.open(ItemRef::Id(item.id.clone())).unwrap();
        editor.finish_load(token, Ok(item));
        editor
    }

    #[test]
    fn opening_a_saved_item_loads_it() {
        let mut editor = EditorModel::new();
        let token = editor.open(ItemRef::Id("x".into())).unwrap();
        assert_eq!(editor.load_state(), &EditorLoad::Loading);
        editor.finish_load(token, Ok(sample_item()));
        assert_eq!(editor.load_state(), &EditorLoad::Ready);
        assert_eq!(editor.draft().title, "Review API changes");
        assert!(!editor.is_dirty());
        assert!(!editor.can_save());
    }

    #[test]
    fn a_stale_load_is_ignored() {
        let mut editor = EditorModel::new();
        let first = editor.open(ItemRef::Id("a".into())).unwrap();
        let second = editor.open(ItemRef::Id("b".into())).unwrap();
        editor.finish_load(
            first,
            Ok(TodoItem {
                id: "a".into(),
                ..sample_item()
            }),
        );
        assert_eq!(editor.load_state(), &EditorLoad::Loading);
        editor.finish_load(
            second,
            Ok(TodoItem {
                id: "b".into(),
                ..sample_item()
            }),
        );
        assert_eq!(editor.saved().unwrap().id, "b");
    }

    #[test]
    fn a_missing_item_and_a_failed_load_differ() {
        let mut editor = EditorModel::new();
        let token = editor.open(ItemRef::Id("x".into())).unwrap();
        editor.finish_load(token, Err(error(404, "")));
        assert_eq!(editor.load_state(), &EditorLoad::Missing);
        let (token, id) = editor.retry_load().unwrap();
        assert_eq!(id, "x");
        editor.finish_load(token, Err(error(503, "")));
        assert!(matches!(editor.load_state(), EditorLoad::Failed(_)));
    }

    #[test]
    fn a_new_draft_creates_with_every_field() {
        let mut editor = EditorModel::new();
        assert_eq!(editor.open(ItemRef::New), None);
        assert!(!editor.can_save());
        editor.edit(Field::Title, |d| d.title = " Buy milk ".into());
        assert!(editor.can_save());
        let request = editor.begin_save().unwrap();
        assert_eq!(
            request,
            SaveRequest::Create(
                json!({"title":"Buy milk","description":null,"priority":"medium","isCompleted":false,"dueDate":null})
            )
        );
        assert!(editor.is_saving());
        assert!(!editor.can_save(), "no duplicate submission");
        let created = TodoItem {
            id: "new-id".into(),
            title: "Buy milk".into(),
            description: None,
            due_date: None,
            priority: Priority::Medium,
            ..sample_item()
        };
        assert_eq!(editor.finish_save(Ok(created)), SaveOutcome::Created("new-id".into()));
        assert_eq!(editor.target(), Some(&ItemRef::Id("new-id".into())));
        assert!(!editor.is_dirty(), "trimmed title matches the saved one");
    }

    #[test]
    fn a_saved_item_sends_only_changes() {
        let mut editor = opened(sample_item());
        editor.edit(Field::Priority, |d| d.priority = Priority::Low);
        let SaveRequest::Patch(id, patch) = editor.begin_save().unwrap() else {
            panic!()
        };
        assert_eq!(id, sample_item().id);
        assert_eq!(Value::Object(patch), json!({"priority":"low"}));
    }

    #[test]
    fn edits_made_while_saving_are_kept() {
        let mut editor = opened(sample_item());
        editor.edit(Field::Priority, |d| d.priority = Priority::Low);
        editor.begin_save().unwrap();
        editor.edit(Field::Title, |d| d.title = "Changed meanwhile".into());
        let returned = TodoItem {
            priority: Priority::Low,
            ..sample_item()
        };
        assert_eq!(editor.finish_save(Ok(returned)), SaveOutcome::Updated);
        assert_eq!(editor.draft().title, "Changed meanwhile");
        assert_eq!(editor.draft().priority, Priority::Low);
        assert!(editor.is_dirty());
    }

    #[test]
    fn field_errors_show_once_touched_or_after_an_attempted_save() {
        let mut editor = EditorModel::new();
        editor.open(ItemRef::New);
        editor.edit(Field::Description, |d| d.description = "x".into());
        assert!(editor.visible_errors().is_empty(), "title not touched yet");
        assert_eq!(editor.begin_save(), None);
        assert_eq!(editor.first_invalid_field(), Some(Field::Title));
        editor.edit(Field::Title, |d| d.title = "ok".into());
        assert!(editor.visible_errors().is_empty());
    }

    #[test]
    fn a_failed_save_keeps_the_draft_and_shows_server_messages() {
        let mut editor = opened(sample_item());
        editor.edit(Field::Title, |d| d.title = "Changed".into());
        editor.begin_save().unwrap();
        let body = r#"{"status":422,"detail":"invalid","errors":{"title":["is taken"],"colour":["unknown field"]}}"#;
        assert_eq!(editor.finish_save(Err(error(422, body))), SaveOutcome::Failed);
        assert_eq!(editor.draft().title, "Changed");
        assert_eq!(editor.visible_errors(), vec![(Field::Title, "is taken".to_owned())]);
        assert_eq!(
            editor.unknown_field_errors(),
            vec![("colour".to_owned(), "unknown field".to_owned())]
        );
        editor.edit(Field::Title, |d| d.title = "Changed again".into());
        assert!(
            editor.visible_errors().is_empty(),
            "editing the field clears its server message"
        );
        assert!(editor.can_save(), "retry is possible");
    }

    #[test]
    fn save_as_new_after_the_item_was_deleted_elsewhere() {
        let mut editor = opened(sample_item());
        editor.edit(Field::Title, |d| d.title = "Keep me".into());
        editor.begin_save().unwrap();
        editor.finish_save(Err(error(404, "")));
        let Some(SaveRequest::Create(body)) = editor.begin_save_as_new() else {
            panic!()
        };
        assert_eq!(body["title"], "Keep me");
        let created = TodoItem {
            id: "other".into(),
            title: "Keep me".into(),
            ..sample_item()
        };
        assert_eq!(editor.finish_save(Ok(created)), SaveOutcome::Created("other".into()));
    }

    #[test]
    fn an_answer_after_the_editor_moved_on_is_ignored() {
        let mut editor = opened(sample_item());
        editor.edit(Field::Title, |d| d.title = "Changed".into());
        editor.begin_save().unwrap();
        editor.open(ItemRef::New);
        assert_eq!(editor.finish_save(Ok(sample_item())), SaveOutcome::Ignored);
        assert_eq!(editor.target(), Some(&ItemRef::New));
    }

    #[test]
    fn discard_returns_to_the_saved_values() {
        let mut editor = opened(sample_item());
        editor.edit(Field::Title, |d| d.title = String::new());
        editor.discard();
        assert_eq!(editor.draft().title, "Review API changes");
        assert!(editor.visible_errors().is_empty());
    }

    #[test]
    fn a_clean_editor_follows_a_completion_change_but_a_dirty_one_does_not() {
        let mut editor = opened(sample_item());
        editor.sync(&TodoItem {
            is_completed: true,
            ..sample_item()
        });
        assert!(editor.draft().is_completed);
        assert!(!editor.is_dirty());

        let mut editor = opened(sample_item());
        editor.edit(Field::Title, |d| d.title = "Mine".into());
        editor.sync(&TodoItem {
            is_completed: true,
            ..sample_item()
        });
        assert!(!editor.draft().is_completed);
        assert_eq!(editor.draft().title, "Mine");
    }

    #[test]
    fn delete_confirms_and_treats_404_as_gone() {
        let mut editor = opened(sample_item());
        assert_eq!(editor.begin_delete(), None, "not before confirming");
        editor.ask_delete();
        editor.cancel_delete();
        assert_eq!(editor.delete_state(), &DeleteState::Closed);
        editor.ask_delete();
        assert_eq!(editor.begin_delete(), Some(sample_item().id));
        assert!(!editor.finish_delete(Err(error(503, ""))));
        assert!(matches!(editor.delete_state(), DeleteState::Failed(_)));
        assert!(editor.begin_delete().is_some(), "a failed delete can be tried again");
        assert!(editor.finish_delete(Err(error(404, ""))));
        let mut editor = opened(sample_item());
        editor.ask_delete();
        editor.begin_delete();
        assert!(editor.finish_delete(Ok(())));
    }

    #[test]
    fn a_new_draft_cannot_be_deleted() {
        let mut editor = EditorModel::new();
        editor.open(ItemRef::New);
        editor.ask_delete();
        assert_eq!(editor.delete_state(), &DeleteState::Closed);
    }
}
