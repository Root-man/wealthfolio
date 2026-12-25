//! Prices and account values within the day, one point per portfolio refresh.
//! The daily rows stay the only input of the portfolio engine.

use std::str::FromStr;
use std::sync::Arc;

use chrono::{DateTime, NaiveDate, SecondsFormat, Utc};
use diesel::prelude::*;
use diesel::sql_query;
use diesel::sql_types::{Nullable, Text};
use rust_decimal::Decimal;
use serde::Serialize;

use crate::db::{get_connection, DbPool, WriteHandle};
use crate::errors::{IntoCore, StorageError};
use crate::market_data::SOURCE_PRIORITY_CASE_Q;
use wealthfolio_core::errors::Result;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IntradayPoint {
    pub recorded_at: String,
    /// Day of the daily row this point was copied from.
    pub day: String,
    pub value: Decimal,
    pub currency: String,
}

#[derive(QueryableByName)]
struct PointRow {
    #[diesel(sql_type = Text)]
    recorded_at: String,
    #[diesel(sql_type = Text)]
    day: String,
    #[diesel(sql_type = Nullable<Text>)]
    value: Option<String>,
    #[diesel(sql_type = Text)]
    currency: String,
}

pub struct IntradayRepository {
    pool: Arc<DbPool>,
    writer: WriteHandle,
}

impl IntradayRepository {
    pub fn new(pool: Arc<DbPool>, writer: WriteHandle) -> Self {
        Self { pool, writer }
    }

    /// Copies the current price of every asset and the current value of every
    /// account that is not archived. Prices that did not change add nothing.
    /// Account values are written together or not at all, so the accounts of
    /// any scope add up at each recorded time.
    // shortcut: past points are not adjusted for splits or backdated activities, fix if a 1W chart must hide such a jump
    pub async fn record(&self, now: DateTime<Utc>) -> Result<()> {
        let recorded_at = now.to_rfc3339_opts(SecondsFormat::Millis, true);
        self.writer
            .exec(move |conn| {
                sql_query(format!(
                    "INSERT INTO intraday_quotes (asset_id, recorded_at, day, price, currency, source) \
                     SELECT q.asset_id, ?1, q.day, q.close, q.currency, q.source \
                     FROM assets a JOIN quotes q ON q.id = ( \
                         SELECT q.id FROM quotes q \
                         WHERE q.asset_id = a.id AND q.day <= date(?1, '+1 day') \
                         ORDER BY q.day DESC, {SOURCE_PRIORITY_CASE_Q} ASC, q.timestamp DESC LIMIT 1) \
                     WHERE q.close IS NOT ( \
                         SELECT i.price FROM intraday_quotes i WHERE i.asset_id = a.id \
                         ORDER BY i.recorded_at DESC LIMIT 1)"
                ))
                .bind::<Text, _>(&recorded_at)
                .execute(conn)
                .map_err(StorageError::from)?;
                sql_query(
                    "WITH current AS ( \
                         SELECT v.account_id, v.valuation_date AS day, v.base_currency, \
                             CASE v.value_status_base WHEN 'COMPLETE' THEN v.total_value_base END AS value \
                         FROM accounts a JOIN daily_account_valuation v ON v.id = ( \
                             SELECT d.id FROM daily_account_valuation d WHERE d.account_id = a.id \
                             ORDER BY d.valuation_date DESC LIMIT 1) \
                         WHERE a.is_archived = 0) \
                     INSERT INTO intraday_valuations (account_id, recorded_at, day, value, base_currency) \
                     SELECT account_id, ?1, day, value, base_currency FROM current \
                     WHERE EXISTS ( \
                         SELECT 1 FROM current c WHERE c.value IS NOT ( \
                             SELECT i.value FROM intraday_valuations i WHERE i.account_id = c.account_id \
                             ORDER BY i.recorded_at DESC LIMIT 1))",
                )
                .bind::<Text, _>(&recorded_at)
                .execute(conn)
                .map_err(StorageError::from)?;
                Ok(())
            })
            .await
    }

    /// An asset's points for the days from `start` on, oldest first.
    pub fn quotes(&self, asset_id: &str, start: NaiveDate) -> Result<Vec<IntradayPoint>> {
        let rows = sql_query(
            "SELECT recorded_at, day, price AS value, currency FROM intraday_quotes \
             WHERE asset_id = ?1 AND day >= ?2 AND recorded_at >= date(?2, '-1 day') \
             ORDER BY recorded_at",
        )
        .bind::<Text, _>(asset_id)
        .bind::<Text, _>(start.to_string())
        .load(&mut get_connection(&self.pool)?)
        .into_core()?;
        Ok(totals(&rows))
    }

    /// The accounts' summed points in `base_currency` for the days from `start`
    /// on, oldest first. A time at which one of them had no full value is left out.
    pub fn valuations(
        &self,
        account_ids: &[String],
        base_currency: &str,
        start: NaiveDate,
    ) -> Result<Vec<IntradayPoint>> {
        let rows = sql_query(
            "SELECT recorded_at, day, value, base_currency AS currency FROM intraday_valuations \
             WHERE account_id IN (SELECT value FROM json_each(?1)) AND base_currency = ?2 \
               AND day >= ?3 AND recorded_at >= date(?3, '-1 day') \
             ORDER BY recorded_at, day DESC",
        )
        .bind::<Text, _>(serde_json::json!(account_ids).to_string())
        .bind::<Text, _>(base_currency)
        .bind::<Text, _>(start.to_string())
        .load(&mut get_connection(&self.pool)?)
        .into_core()?;
        Ok(totals(&rows))
    }
}

/// One point per recorded time, from rows ordered by it.
fn totals(rows: &[PointRow]) -> Vec<IntradayPoint> {
    rows.chunk_by(|a, b| a.recorded_at == b.recorded_at)
        .filter_map(|batch| {
            let value = batch
                .iter()
                .map(|row| Decimal::from_str(row.value.as_deref()?).ok())
                .sum::<Option<Decimal>>()?;
            Some(IntradayPoint {
                recorded_at: batch[0].recorded_at.clone(),
                day: batch[0].day.clone(),
                value,
                currency: batch[0].currency.clone(),
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{create_pool, run_migrations, write_actor::spawn_writer, TestDir};
    use diesel::connection::SimpleConnection;

    fn repository() -> (IntradayRepository, TestDir) {
        std::env::set_var("CONNECT_API_URL", "http://test.local");
        let dir = TestDir::new();
        let path = dir.path().join("test.db").to_string_lossy().to_string();
        run_migrations(&path).unwrap();
        let pool = create_pool(&path).unwrap();
        let writer = spawn_writer((*pool).clone()).unwrap();
        let repo = IntradayRepository::new(pool, writer);
        run(
            &repo,
            "INSERT INTO assets (id, kind, quote_mode, quote_ccy) VALUES
                ('stock', 'INVESTMENT', 'MARKET', 'USD');
             INSERT INTO accounts (id, name, account_type, currency, is_default, is_active, is_archived, created_at, updated_at)
             VALUES ('a', 'A', 'SECURITIES', 'USD', 0, 1, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
                    ('b', 'B', 'SECURITIES', 'USD', 0, 1, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
                    ('old', 'Old', 'SECURITIES', 'USD', 0, 1, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);",
        );
        (repo, dir)
    }

    fn run(repo: &IntradayRepository, sql: &str) {
        get_connection(&repo.pool)
            .unwrap()
            .batch_execute(sql)
            .unwrap();
    }

    fn set_price(repo: &IntradayRepository, day: &str, source: &str, price: &str) {
        run(repo, &format!(
            "INSERT INTO quotes (id, asset_id, day, source, close, currency, created_at, timestamp)
             VALUES ('stock_{day}_{source}', 'stock', '{day}', '{source}', '{price}', 'USD', '{day}T12:00:00Z', '{day}T12:00:00Z')
             ON CONFLICT (asset_id, day, source) DO UPDATE SET close = excluded.close"
        ));
    }

    fn set_value(repo: &IntradayRepository, account: &str, day: &str, value: &str, status: &str) {
        run(repo, &format!(
            "INSERT OR REPLACE INTO daily_account_valuation (id, account_id, valuation_date, account_currency,
                base_currency, fx_rate_to_base, cash_balance, investment_market_value, total_value,
                cost_basis, net_contribution, total_value_base, value_status_base)
             VALUES ('{account}_{day}', '{account}', '{day}', 'USD', 'USD', '1', '0', '0', '0', '0', '0', '{value}', '{status}')"
        ));
    }

    fn at(time: &str) -> DateTime<Utc> {
        format!("2026-12-{time}:00Z").parse().unwrap()
    }

    fn values(points: Vec<IntradayPoint>) -> Vec<(String, String, String)> {
        points
            .into_iter()
            .map(|p| {
                (
                    p.recorded_at[8..16].to_string(),
                    p.day,
                    p.value.normalize().to_string(),
                )
            })
            .collect()
    }

    const DAY: &str = "2026-12-24";
    fn start() -> NaiveDate {
        DAY.parse().unwrap()
    }

    #[tokio::test]
    async fn each_changed_price_adds_one_point_and_the_day_keeps_one_quote() {
        let (repo, _dir) = repository();
        set_price(&repo, "2026-12-23", "YAHOO", "9");
        repo.record(at("23T20:00")).await.unwrap();
        // A price dated far ahead is not the current one.
        set_price(&repo, "2027-06-01", "MANUAL", "99");
        for (time, price) in [("24T15:00", "10"), ("24T16:00", "11"), ("24T17:00", "11")] {
            set_price(&repo, DAY, "YAHOO", price);
            repo.record(at(time)).await.unwrap();
        }
        // The price typed in outranks the provider's, as everywhere else.
        set_price(&repo, DAY, "MANUAL", "12.5");
        repo.record(at("24T18:00")).await.unwrap();

        assert_eq!(
            values(repo.quotes("stock", start()).unwrap()),
            [
                ("24T15:00".into(), DAY.into(), "10".into()),
                ("24T16:00".into(), DAY.into(), "11".into()),
                ("24T18:00".into(), DAY.into(), "12.5".into()),
            ]
        );
        #[derive(QueryableByName)]
        struct Count {
            #[diesel(sql_type = diesel::sql_types::BigInt)]
            n: i64,
        }
        let daily: Count = sql_query(
            "SELECT count(*) AS n FROM quotes WHERE day = '2026-12-24' AND source = 'YAHOO'",
        )
        .get_result(&mut get_connection(&repo.pool).unwrap())
        .unwrap();
        assert_eq!(daily.n, 1);

        run(&repo, "DELETE FROM assets WHERE id = 'stock'");
        assert!(repo.quotes("stock", start()).unwrap().is_empty());
    }

    #[tokio::test]
    async fn account_values_add_up_at_each_recorded_time() {
        let (repo, _dir) = repository();
        let both = ["a".to_string(), "b".to_string()];
        set_value(&repo, "a", DAY, "100.10", "COMPLETE");
        set_value(&repo, "b", DAY, "50", "COMPLETE");
        set_value(&repo, "old", DAY, "7", "COMPLETE");
        repo.record(at("24T15:00")).await.unwrap();
        repo.record(at("24T16:00")).await.unwrap();
        // Only one account moves: the other is recorded with it.
        set_value(&repo, "a", DAY, "101", "COMPLETE");
        repo.record(at("24T17:00")).await.unwrap();
        // A partial value never passes for the total.
        set_value(&repo, "b", DAY, "20", "PARTIAL_UNPRICED");
        repo.record(at("24T18:00")).await.unwrap();

        assert_eq!(
            values(repo.valuations(&both, "USD", start()).unwrap()),
            [
                ("24T15:00".into(), DAY.into(), "150.1".into()),
                ("24T17:00".into(), DAY.into(), "151".into()),
            ]
        );
        assert_eq!(
            repo.valuations(&both[..1], "USD", start()).unwrap().len(),
            3
        );
        assert!(repo
            .valuations(&["old".to_string()], "USD", start())
            .unwrap()
            .is_empty());
        // Points recorded under another base currency are not mixed in.
        assert!(repo.valuations(&both, "EUR", start()).unwrap().is_empty());
    }
}
