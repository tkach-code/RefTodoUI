#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Default)]
pub enum View {
    #[default]
    All,
    Today,
    Upcoming,
    Completed,
}

impl View {
    pub const ALL: [View; 4] = [View::All, View::Today, View::Upcoming, View::Completed];

    pub fn as_str(self) -> &'static str {
        match self {
            View::All => "all",
            View::Today => "today",
            View::Upcoming => "upcoming",
            View::Completed => "completed",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|view| view.as_str() == value)
    }

    pub fn label(self) -> &'static str {
        match self {
            View::All => "All",
            View::Today => "Today",
            View::Upcoming => "Upcoming",
            View::Completed => "Completed",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Default)]
pub enum Show {
    #[default]
    All,
    Todo,
    Finished,
}

impl Show {
    pub const ALL: [Show; 3] = [Show::All, Show::Todo, Show::Finished];

    pub fn as_str(self) -> &'static str {
        match self {
            Show::All => "all",
            Show::Todo => "todo",
            Show::Finished => "finished",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|show| show.as_str() == value)
    }

    pub fn label(self) -> &'static str {
        match self {
            Show::All => "All",
            Show::Todo => "To do",
            Show::Finished => "Finished",
        }
    }
}
