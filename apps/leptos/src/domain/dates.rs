use std::fmt;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct CalendarDate {
    pub year: i32,
    pub month: u32,
    pub day: u32,
}

impl CalendarDate {

    pub fn parse(value: &str) -> Option<Self> {
        let bytes = value.as_bytes();
        if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
            return None;
        }
        let digits = |range: std::ops::Range<usize>| -> Option<u32> {
            let part = &value[range];
            part.bytes().all(|b| b.is_ascii_digit()).then(|| part.parse().ok())?
        };
        let year = digits(0..4)? as i32;
        let month = digits(5..7)?;
        let day = digits(8..10)?;
        if !(1..=12).contains(&month) || day < 1 || day > days_in_month(year, month) {
            return None;
        }
        Some(Self { year, month, day })
    }

    pub fn local(epoch_ms: f64, timezone_offset_minutes: i32) -> Self {
        let local_ms = epoch_ms - f64::from(timezone_offset_minutes) * 60_000.0;
        let days = (local_ms / 86_400_000.0).floor() as i64;
        Self::from_days_since_epoch(days)
    }

    fn from_days_since_epoch(days: i64) -> Self {
        let z = days + 719_468;
        let era = z.div_euclid(146_097);
        let doe = z.rem_euclid(146_097);
        let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        let mp = (5 * doy + 2) / 153;
        let day = (doy - (153 * mp + 2) / 5 + 1) as u32;
        let month = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
        let year = (yoe + era * 400 + i64::from(month <= 2)) as i32;
        Self { year, month, day }
    }
}

impl fmt::Display for CalendarDate {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{:04}-{:02}-{:02}", self.year, self.month, self.day)
    }
}

fn days_in_month(year: i32, month: u32) -> u32 {
    match month {
        4 | 6 | 9 | 11 => 30,
        2 if (year % 4 == 0 && year % 100 != 0) || year % 400 == 0 => 29,
        2 => 28,
        _ => 31,
    }
}

pub fn shows_year(due: CalendarDate, today: CalendarDate) -> bool {
    due.year != today.year
}

pub const MONTHS: [&str; 12] = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
];

#[cfg(target_arch = "wasm32")]
pub fn local_today() -> CalendarDate {
    let now = js_sys::Date::new_0();
    CalendarDate::local(now.get_time(), now.get_timezone_offset() as i32)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn date(value: &str) -> CalendarDate {
        CalendarDate::parse(value).unwrap()
    }

    #[test]
    fn parses_real_dates_only() {
        assert_eq!(
            date("2026-12-11"),
            CalendarDate {
                year: 2026,
                month: 12,
                day: 11
            }
        );
        assert_eq!(date("2028-02-29").day, 29);
        for bad in [
            "2026-02-29",
            "2026-13-01",
            "2026-00-10",
            "2026-12-32",
            "2026-1-01",
            "26-12-11",
            "",
            "2026-12-11T00:00",
            "abcd-ef-gh",
        ] {
            assert_eq!(CalendarDate::parse(bad), None, "{bad}");
        }
    }

    #[test]
    fn displays_as_iso_date() {
        assert_eq!(date("2026-01-05").to_string(), "2026-01-05");
    }

    #[test]
    fn compares_chronologically() {
        assert!(date("2026-12-10") < date("2026-12-11"));
        assert!(date("2026-12-31") < date("2027-01-01"));
    }

    #[test]
    fn local_date_is_not_the_utc_date() {

        let epoch_ms = 1_797_049_800_000.0;
        assert_eq!(CalendarDate::local(epoch_ms, 0), date("2026-12-12"));
        assert_eq!(CalendarDate::local(epoch_ms, 300), date("2026-12-11"));

        assert_eq!(CalendarDate::local(epoch_ms, -540), date("2026-12-12"));
    }

    #[test]
    fn local_date_before_1970_and_at_year_ends() {
        assert_eq!(CalendarDate::local(0.0, 0), date("1970-01-01"));
        assert_eq!(CalendarDate::local(-1.0, 0), date("1969-12-31"));
        assert_eq!(CalendarDate::local(1_798_761_599_000.0, 0), date("2026-12-31"));
    }

    #[test]
    fn year_is_shown_outside_the_current_year() {
        assert!(!shows_year(date("2026-03-01"), date("2026-12-11")));
        assert!(shows_year(date("2027-01-01"), date("2026-12-11")));
    }
}
