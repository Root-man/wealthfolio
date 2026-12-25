-- One point per refresh, beside the daily rows that quotes and
-- daily_account_valuation keep. `day` is the day of the daily row a point was
-- copied from, so readers match the two without converting time zones.
CREATE TABLE intraday_quotes (
    asset_id    TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE ON UPDATE CASCADE,
    recorded_at TEXT NOT NULL,
    day         TEXT NOT NULL,
    price       TEXT NOT NULL,
    currency    TEXT NOT NULL,
    source      TEXT NOT NULL,
    PRIMARY KEY (asset_id, recorded_at)
) WITHOUT ROWID;

-- `value` is NULL when the account could not be fully valued at that time.
CREATE TABLE intraday_valuations (
    account_id    TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE ON UPDATE CASCADE,
    recorded_at   TEXT NOT NULL,
    day           TEXT NOT NULL,
    value         TEXT,
    base_currency TEXT NOT NULL,
    PRIMARY KEY (account_id, recorded_at)
) WITHOUT ROWID;
