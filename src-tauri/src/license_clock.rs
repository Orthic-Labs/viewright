pub(crate) const CLOCK_ROLLBACK_TOLERANCE_SECS: i64 = 300;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct LicenseClockState {
    pub highest_seen: i64,
    pub trusted_process: String,
    pub last_server_iat: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum LicenseClockDecision {
    Trusted {
        effective_now: i64,
        next: LicenseClockState,
    },
    Rollback {
        highest_seen: i64,
    },
}

pub(crate) fn reconcile_license_clock(
    wall_now: i64,
    monotonic_now: i64,
    process_id: &str,
    prior: Option<&LicenseClockState>,
) -> LicenseClockDecision {
    let Some(prior) = prior else {
        let effective_now = wall_now.max(monotonic_now);
        return LicenseClockDecision::Trusted {
            effective_now,
            next: LicenseClockState {
                highest_seen: effective_now,
                trusted_process: process_id.to_string(),
                last_server_iat: 0,
            },
        };
    };

    if wall_now.saturating_add(CLOCK_ROLLBACK_TOLERANCE_SECS) < prior.highest_seen {
        return LicenseClockDecision::Rollback {
            highest_seen: prior.highest_seen,
        };
    }

    // A restarted process has no surviving monotonic anchor. Reusing an equal
    // wall-clock second across restarts would otherwise freeze local expiry.
    if prior.trusted_process != process_id && wall_now <= prior.highest_seen {
        return LicenseClockDecision::Rollback {
            highest_seen: prior.highest_seen,
        };
    }

    let clock_is_not_advancing =
        wall_now < prior.highest_seen || monotonic_now.saturating_sub(wall_now) > 2;
    if clock_is_not_advancing {
        if prior.trusted_process != process_id {
            return LicenseClockDecision::Rollback {
                highest_seen: prior.highest_seen,
            };
        }
        let effective_now = prior.highest_seen.max(monotonic_now);
        return LicenseClockDecision::Trusted {
            effective_now,
            next: LicenseClockState {
                highest_seen: effective_now,
                trusted_process: process_id.to_string(),
                last_server_iat: prior.last_server_iat,
            },
        };
    }

    let effective_now = wall_now.max(monotonic_now).max(prior.highest_seen);
    LicenseClockDecision::Trusted {
        effective_now,
        next: LicenseClockState {
            highest_seen: effective_now,
            trusted_process: process_id.to_string(),
            last_server_iat: prior.last_server_iat,
        },
    }
}

pub(crate) fn reanchor_license_clock(
    server_iat: i64,
    process_id: &str,
    prior: &LicenseClockState,
) -> Option<LicenseClockState> {
    (server_iat > prior.last_server_iat).then(|| LicenseClockState {
        highest_seen: server_iat,
        trusted_process: process_id.to_string(),
        last_server_iat: server_iat,
    })
}

#[cfg(test)]
mod tests {
    use super::{
        reanchor_license_clock, reconcile_license_clock, LicenseClockDecision, LicenseClockState,
        CLOCK_ROLLBACK_TOLERANCE_SECS,
    };

    fn state(highest_seen: i64, trusted_process: &str, last_server_iat: i64) -> LicenseClockState {
        LicenseClockState {
            highest_seen,
            trusted_process: trusted_process.to_string(),
            last_server_iat,
        }
    }

    #[test]
    fn same_process_rollback_advances_with_monotonic_time() {
        assert_eq!(
            reconcile_license_clock(
                9_800,
                10_010,
                "process-a",
                Some(&state(10_000, "process-a", 9_000)),
            ),
            LicenseClockDecision::Trusted {
                effective_now: 10_010,
                next: state(10_010, "process-a", 9_000),
            }
        );
    }

    #[test]
    fn rollback_after_restart_fails_closed() {
        assert_eq!(
            reconcile_license_clock(
                9_900,
                10_001,
                "process-b",
                Some(&state(10_000, "process-a", 9_000)),
            ),
            LicenseClockDecision::Rollback {
                highest_seen: 10_000,
            }
        );
    }

    #[test]
    fn equal_time_restart_cannot_freeze_expiry() {
        assert_eq!(
            reconcile_license_clock(
                10_000,
                10_000,
                "process-b",
                Some(&state(10_000, "process-a", 9_000)),
            ),
            LicenseClockDecision::Rollback {
                highest_seen: 10_000,
            }
        );
    }

    #[test]
    fn severe_rollback_fails_immediately() {
        assert_eq!(
            reconcile_license_clock(
                10_000 - CLOCK_ROLLBACK_TOLERANCE_SECS - 1,
                10_001,
                "process-a",
                Some(&state(10_000, "process-a", 9_000)),
            ),
            LicenseClockDecision::Rollback {
                highest_seen: 10_000,
            }
        );
    }

    #[test]
    fn corrected_wall_clock_clears_rollback_state() {
        assert_eq!(
            reconcile_license_clock(
                10_020,
                10_020,
                "process-b",
                Some(&state(10_010, "process-a", 9_000)),
            ),
            LicenseClockDecision::Trusted {
                effective_now: 10_020,
                next: state(10_020, "process-b", 9_000),
            }
        );
    }

    #[test]
    fn fresh_server_time_reanchors_replay_guard() {
        assert_eq!(
            reanchor_license_clock(12_345, "process-b", &state(99_999, "process-a", 12_000)),
            Some(state(12_345, "process-b", 12_345))
        );
    }

    #[test]
    fn replayed_server_time_cannot_rewind_ledger() {
        assert_eq!(
            reanchor_license_clock(12_000, "process-b", &state(99_999, "process-a", 12_000)),
            None
        );
    }
}
