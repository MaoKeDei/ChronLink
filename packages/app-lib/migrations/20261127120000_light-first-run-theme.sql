-- The settings row is created by the initial migration's column defaults, and a later rebuild
-- kept the upstream theme default of 'dark'. ChronLink ships a light first-run theme, so the
-- stored row has to agree with Settings::default() before any user can change it.
UPDATE settings SET theme = 'light';
