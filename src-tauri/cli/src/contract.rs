//! The published tool list (`viewright-cli contract --json`).

use rightkit_agent_tools::app_contract::{
    AppApproval, AppAvailability, AppContract, AppEffect, AppTool, APP_CONTRACT_SCHEMA_ID,
    APP_CONTRACT_VERSION,
};
use serde_json::{json, Value};

fn path_input() -> Value {
    json!({
        "type": "object",
        "properties": { "path": { "type": "string", "description": "path of an existing file" } },
        "required": ["path"]
    })
}

fn tool(
    name: &str,
    summary: &str,
    schemas: (Value, Value),
    effect: AppEffect,
    availability: AppAvailability,
) -> AppTool {
    AppTool {
        name: name.into(),
        summary: summary.into(),
        input_schema: schemas.0,
        output_schema: schemas.1,
        events_schema: None,
        effect,
        approval: AppApproval::None,
        availability,
        licence: "free".into(),
        long_running: false,
        idempotent: true,
        required_scopes: Vec::new(),
        cancellable: None,
        verification: None,
        schema_revision: None,
    }
}

pub fn contract() -> AppContract {
    AppContract {
        contract: "viewright-cli".into(),
        contract_version: APP_CONTRACT_VERSION,
        schema: APP_CONTRACT_SCHEMA_ID.into(),
        app: "viewright".into(),
        app_version: env!("CARGO_PKG_VERSION").into(),
        bundle_id: "app.viewright".into(),
        platforms: vec!["macos".into(), "windows".into()],
        exit_codes: json!({
            "0": "done",
            "1": "state not reached",
            "2": "refused or bad usage",
            "3": "no result known"
        }),
        conventions: json!({
            "output": "one JSON value on stdout",
            "errors": "{\"error\":{\"code\",\"message\"}}"
        }),
        tools: vec![
            tool(
                "contract",
                "Print this tool list",
                (json!({ "type": "object" }), json!({ "type": "object" })),
                AppEffect::Read,
                AppAvailability::Engine,
            ),
            tool(
                "info",
                "Format, size and modified time of a file, without opening the app",
                (
                    path_input(),
                    json!({
                        "type": "object",
                        "properties": {
                            "path": { "type": "string" },
                            "format": { "type": "string" },
                            "opens": { "type": "boolean" },
                            "size": { "type": "integer" },
                            "modified_ms": { "type": "integer" }
                        },
                        "required": ["path", "format", "opens", "size", "modified_ms"]
                    }),
                ),
                AppEffect::Read,
                AppAvailability::Engine,
            ),
            tool(
                "open",
                "Open a file in ViewRight, starting the app in the background when it is closed",
                (
                    path_input(),
                    json!({
                        "type": "object",
                        "properties": { "accepted": { "type": "boolean" } },
                        "required": ["accepted"]
                    }),
                ),
                AppEffect::Write,
                AppAvailability::Host,
            ),
        ],
        obligations: None,
    }
}
