package main

import "net/http"

const communitySchema = `
CREATE TABLE IF NOT EXISTS platform_guilds(id TEXT PRIMARY KEY,name TEXT NOT NULL UNIQUE,tag TEXT NOT NULL UNIQUE,notice TEXT NOT NULL DEFAULT '',created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS platform_guild_members(uid TEXT PRIMARY KEY,gid TEXT NOT NULL REFERENCES platform_guilds ON DELETE CASCADE,role TEXT NOT NULL CHECK(role IN ('owner','officer','member')),joined INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS guild_members_gid ON platform_guild_members(gid);
CREATE TABLE IF NOT EXISTS platform_guild_rooms(code TEXT PRIMARY KEY REFERENCES rooms ON DELETE CASCADE,gid TEXT NOT NULL REFERENCES platform_guilds ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS platform_parties(id TEXT PRIMARY KEY,leader TEXT NOT NULL,size INTEGER NOT NULL CHECK(size IN (2,3)));
CREATE TABLE IF NOT EXISTS platform_party_members(uid TEXT PRIMARY KEY,party TEXT NOT NULL REFERENCES platform_parties ON DELETE CASCADE,idleSince INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS party_members_party ON platform_party_members(party);
CREATE TABLE IF NOT EXISTS platform_party_invites(party TEXT NOT NULL REFERENCES platform_parties ON DELETE CASCADE,target TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(party,target));
CREATE TABLE IF NOT EXISTS platform_channel_messages(id INTEGER PRIMARY KEY,channel TEXT NOT NULL,uid TEXT NOT NULL,nonce TEXT NOT NULL,body TEXT NOT NULL,at INTEGER NOT NULL,UNIQUE(channel,uid,nonce));
CREATE INDEX IF NOT EXISTS channel_recent ON platform_channel_messages(channel,id);
CREATE INDEX IF NOT EXISTS channel_limits ON platform_channel_messages(uid,at);
CREATE TABLE IF NOT EXISTS platform_growth(id TEXT NOT NULL,uid TEXT NOT NULL,gid TEXT NOT NULL,ended INTEGER NOT NULL,queue TEXT NOT NULL,hero TEXT NOT NULL,won INTEGER NOT NULL,mvp INTEGER NOT NULL,xp INTEGER NOT NULL,kills INTEGER NOT NULL,heal INTEGER NOT NULL,damage INTEGER NOT NULL,triple INTEGER NOT NULL,duelist INTEGER NOT NULL,sweep INTEGER NOT NULL,vanguard INTEGER NOT NULL,PRIMARY KEY(id,uid));
CREATE INDEX IF NOT EXISTS growth_person ON platform_growth(uid,ended);
CREATE INDEX IF NOT EXISTS growth_week ON platform_growth(ended,gid);
CREATE INDEX IF NOT EXISTS growth_master ON platform_growth(hero,uid);
CREATE TABLE IF NOT EXISTS platform_task_rewards(uid TEXT NOT NULL,period INTEGER NOT NULL,task TEXT NOT NULL,xp INTEGER NOT NULL,PRIMARY KEY(uid,period,task));
CREATE TABLE IF NOT EXISTS platform_cosmetics(uid TEXT PRIMARY KEY,title TEXT NOT NULL DEFAULT '',frame TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS platform_worn(uid TEXT NOT NULL,slot TEXT NOT NULL,id TEXT NOT NULL,name TEXT NOT NULL,PRIMARY KEY(uid,slot));
CREATE TRIGGER IF NOT EXISTS community_account_removed AFTER UPDATE OF deleted ON platform_accounts WHEN NEW.deleted=1 AND OLD.deleted=0 BEGIN
 UPDATE platform_guild_members SET role='owner' WHERE uid=(SELECT uid FROM platform_guild_members WHERE gid=(SELECT gid FROM platform_guild_members WHERE uid=NEW.uid AND role='owner') AND uid!=NEW.uid ORDER BY CASE WHEN role='officer' THEN 0 ELSE 1 END,joined,uid LIMIT 1);
 DELETE FROM platform_guild_members WHERE uid=NEW.uid;
 DELETE FROM platform_guilds WHERE NOT EXISTS(SELECT 1 FROM platform_guild_members m WHERE m.gid=platform_guilds.id);
 DELETE FROM platform_parties WHERE leader=NEW.uid;
 DELETE FROM platform_party_members WHERE uid=NEW.uid;
 DELETE FROM platform_party_invites WHERE target=NEW.uid;
 DELETE FROM platform_channel_messages WHERE uid=NEW.uid;
 DELETE FROM platform_worn WHERE uid=NEW.uid;
 DELETE FROM platform_cosmetics WHERE uid=NEW.uid;
END;
-- Refresh the derived view for existing installations without rewriting earned XP.
DROP TRIGGER IF EXISTS platform_record_growth;
DROP VIEW IF EXISTS platform_growth_source;
CREATE VIEW platform_growth_source AS
WITH facts AS (
 SELECT a.id, s.uid, s.seat, coalesce(g.gid,'') gid, a.ended, coalesce(m.queue,'custom') queue, s.hero, s.stats, r.payload, s.role, a.winner,
 CASE WHEN s.role IN ('主公','忠臣') THEN '主公与忠臣' ELSE s.role END camp,
 coalesce(mp.left_early,0) left_early
 FROM platform_results s JOIN platform_archive a USING(id) JOIN platform_incarnations i ON i.id=a.incarnation
 JOIN rooms r ON r.code=i.code AND coalesce(json_extract(r.payload,'$.matchNumber'),1)=a.match
 LEFT JOIN platform_matches m ON m.id=json_extract(r.payload,'$.platformMatchId')
 LEFT JOIN platform_match_players mp ON mp.match_id=m.id AND mp.uid=s.uid
 LEFT JOIN platform_guild_members g ON g.uid=s.uid AND g.joined<=a.ended
 WHERE json_extract(r.payload,'$.phase')='ended' AND s.hero!=''
 AND NOT EXISTS(SELECT 1 FROM json_each(r.payload,'$.seats') WHERE json_extract(value,'$.kind')!='human')
 AND NOT EXISTS(SELECT 1 FROM platform_match_bots b WHERE b.match_id=m.id)
), scores AS (
 SELECT *, (camp!='' AND (camp=winner OR camp||'胜利'=winner) AND NOT left_early) won,
 (NOT left_early AND seat=(SELECT key FROM json_each(payload,'$.game.stats.seats') st
 ORDER BY coalesce(json_extract(st.value,'$.dealt'),0)+2*coalesce(json_extract(st.value,'$.kills'),0)+coalesce(json_extract(st.value,'$.healed'),0)+coalesce(json_extract(st.value,'$.skipped'),0)+coalesce(json_extract(st.value,'$.drawSkips'),0)+coalesce(json_extract(st.value,'$.chains'),0) DESC,key LIMIT 1)) mvp
 FROM facts)
SELECT id,uid,gid,ended,queue,hero,won,coalesce(mvp,0) mvp,
 CASE WHEN left_early THEN 0 ELSE ((CASE WHEN won THEN 30 ELSE 15 END)+10*coalesce(mvp,0))/(CASE WHEN queue='custom' THEN 2 ELSE 1 END) END xp,
 coalesce(json_extract(stats,'$.kills'),0) kills, coalesce(json_extract(stats,'$.healed'),0) heal, coalesce(json_extract(stats,'$.dealt'),0) damage,
 coalesce(json_extract(stats,'$.maxTurnKills'),0)>=3 triple,
 (won AND role='内奸' AND coalesce(json_extract(stats,'$.wonLordDuel'),0)) duelist,
 -- SQLite AND does not short-circuit JSON path evaluation. Only a duel has an opponent at 1-seat.
 CASE WHEN won AND json_extract(payload,'$.game.mode')='duel1v1' AND seat IN (0,1)
 THEN (json_array_length(payload,'$.game.competition.fallen['||seat||']')=0
   AND json_array_length(payload,'$.game.competition.fallen['||(1-seat)||']')=3) IS TRUE
 ELSE 0 END sweep,
 (won AND json_extract(payload,'$.game.mode')='team3v3' AND (SELECT count(*) FROM json_each(payload,'$.game.players') pl WHERE pl.key NOT IN(1,4) AND json_extract(pl.value,'$.role')=role AND json_extract(pl.value,'$.alive')=1)=2) IS TRUE vanguard
FROM scores;
CREATE TRIGGER IF NOT EXISTS platform_record_growth AFTER INSERT ON platform_results BEGIN
 INSERT OR IGNORE INTO platform_growth SELECT * FROM platform_growth_source WHERE id=NEW.id AND uid=NEW.uid;
END;
`

func (p *platform) communityRoutes(mux *http.ServeMux) error {
	tx, err := p.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec(communitySchema); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	// Older archives can only be scored while the exact terminal room is still available.
	if _, err := p.db.Exec(`INSERT OR IGNORE INTO platform_growth SELECT s.* FROM platform_growth_source s WHERE NOT EXISTS(SELECT 1 FROM platform_growth g WHERE g.id=s.id AND g.uid=s.uid)`); err != nil {
		return err
	}
	mux.HandleFunc("GET /api/community", p.communityState)
	mux.HandleFunc("POST /api/community", p.communityChange)
	mux.HandleFunc("GET /api/channel", p.channel)
	mux.HandleFunc("POST /api/channel", p.channel)
	mux.HandleFunc("GET /api/growth", p.growthRead)
	mux.HandleFunc("POST /api/growth", p.growthWrite)
	return nil
}
