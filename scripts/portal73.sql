CREATE TABLE IF NOT EXISTS portal_access(client TEXT PRIMARY KEY,enabled INTEGER NOT NULL,mb INTEGER NOT NULL,updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS portal_inbox(id TEXT PRIMARY KEY,client TEXT NOT NULL,title TEXT NOT NULL,message TEXT NOT NULL,created TEXT NOT NULL,seen TEXT,email TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS portal_feed ON portal_inbox(client,created DESC);
CREATE TABLE IF NOT EXISTS portal_usage(k TEXT PRIMARY KEY,n INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS portal_ref ON sends(json_extract(data,'$.ref'),kind);
CREATE INDEX IF NOT EXISTS portal_client ON requests(json_extract(data,'$.clientId'));
