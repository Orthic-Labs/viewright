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
