CREATE TABLE sailors (id bigint NOT NULL, name text);
CREATE TABLE vessels (id bigint NOT NULL, name text, berth text, captain_id bigint);
CREATE TABLE dinghy_loans (id bigint NOT NULL, sailor_id bigint, due_on date);
