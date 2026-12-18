-- 0066 The network profile is drafted by the agent from the company's own material (docs/public-agent.md, Stage A):
-- a company profile, brochure or capability file a person uploads, or the company's website. `read_meta` keeps
-- what was read for the last draft (file names and site pages, when, by whom, which fields it filled and the points
-- it could not settle) so the person checking the draft sees where each part came from. The files themselves are
-- never stored. Nothing is published until a person presses Publish.
alter table merch.network_profiles add column if not exists read_meta jsonb;
