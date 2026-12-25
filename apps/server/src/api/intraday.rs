//! Prices and account values within the day, recorded after each refresh.

use std::sync::Arc;

use axum::{
    extract::Query,
    routing::{get, post},
    Extension, Json, Router,
};
use wealthfolio_core::{accounts::AccountPurpose, portfolios::AccountScope};
use wealthfolio_storage_sqlite::intraday::IntradayPoint;

use super::shared::parse_date;
use crate::{error::ApiResult, main_lib::AppState};

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct QuotesQuery {
    asset_id: String,
    start_date: String,
}

async fn get_intraday_quotes(
    Extension(state): Extension<Arc<AppState>>,
    Query(query): Query<QuotesQuery>,
) -> ApiResult<Json<Vec<IntradayPoint>>> {
    let start = parse_date(&query.start_date, "startDate")?;
    Ok(Json(
        state.intraday_repository.quotes(&query.asset_id, start)?,
    ))
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ValuationsBody {
    filter: AccountScope,
    start_date: String,
}

/// Covers the same accounts as `/valuations/history/query`.
async fn get_intraday_valuations(
    Extension(state): Extension<Arc<AppState>>,
    Json(body): Json<ValuationsBody>,
) -> ApiResult<Json<Vec<IntradayPoint>>> {
    let start = parse_date(&body.start_date, "startDate")?;
    let base_currency = state.base_currency()?;
    let scope = state.portfolio_service.resolve_account_scope_for_purpose(
        &body.filter,
        &base_currency,
        AccountPurpose::Holdings,
    )?;
    Ok(Json(state.intraday_repository.valuations(
        &scope.account_ids,
        &base_currency,
        start,
    )?))
}

pub fn router<S: Clone + Send + Sync + 'static>() -> Router<S> {
    Router::new()
        .route("/market-data/quotes/intraday", get(get_intraday_quotes))
        .route("/valuations/intraday/query", post(get_intraday_valuations))
}
