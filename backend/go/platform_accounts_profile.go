package main

import (
	"crypto/hmac"
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
	"unicode/utf8"
)

type accountPrivacy struct {
	Invisible      bool `json:"invisible"`
	StrangerDM     bool `json:"strangerDM"`
	PublicHistory  bool `json:"publicHistory"`
	FriendSpectate bool `json:"friendSpectate"`
}
type accountBio struct {
	Avatar    string         `json:"avatar"`
	Signature string         `json:"signature"`
	Favorites []string       `json:"favorites"`
	Privacy   accountPrivacy `json:"privacy"`
}
type accountProfile struct {
	UID      string `json:"uid"`
	Handle   string `json:"handle"`
	Email    string `json:"email,omitempty"`
	DeleteAt int64  `json:"deleteAt,omitempty"`
	Created  int64  `json:"created"`
	accountBio
}

func (a *accountService) writeProfile(w http.ResponseWriter, uid string) {
	var v accountProfile
	var raw string
	err := a.db.QueryRow("SELECT uid,email,handle,created,delete_at,bio FROM platform_accounts WHERE uid=? AND deleted=0", uid).Scan(&v.UID, &v.Email, &v.Handle, &v.Created, &v.DeleteAt, &raw)
	if err == nil {
		err = json.Unmarshal([]byte(raw), &v.accountBio)
	}
	if v.Favorites == nil {
		v.Favorites = []string{}
	}
	accountReply(w, map[string]any{"profile": v}, err)
}
func (a *accountService) profile(w http.ResponseWriter, r *http.Request) {
	c, err := a.identity(r)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	a.writeProfile(w, c.UID)
}
func (a *accountService) editProfile(w http.ResponseWriter, r *http.Request) {
	c, err := a.identity(r)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	var in struct {
		Handle, Avatar, Signature *string
		Favorites                 *[]string
		Privacy                   *accountPrivacy
	}
	if err = accountInput(w, r, &in); err != nil {
		accountReply(w, nil, err)
		return
	}
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	defer tx.Rollback()
	var handle, raw string
	var renamed int64
	err = tx.QueryRow("SELECT handle,bio,renamed FROM platform_accounts WHERE uid=?", c.UID).Scan(&handle, &raw, &renamed)
	var bio accountBio
	if err == nil {
		err = json.Unmarshal([]byte(raw), &bio)
	}
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	if in.Handle != nil && *in.Handle != handle {
		if !a.handle(*in.Handle) {
			accountReply(w, nil, invalid("昵称格式无效。"))
			return
		}
		now := a.clock().Unix()
		if renamed > now-30*86400 {
			accountReply(w, nil, accountErr{409, "每30天可改名一次。"})
			return
		}
		var used bool
		err = tx.QueryRow("SELECT EXISTS(SELECT 1 FROM platform_accounts WHERE handle=? AND uid<>?)", *in.Handle, c.UID).Scan(&used)
		if err != nil {
			accountReply(w, nil, err)
			return
		}
		if used {
			accountReply(w, nil, accountErr{409, "昵称已被使用。"})
			return
		}
		handle = *in.Handle
		renamed = now
	}
	if in.Signature != nil {
		if utf8.RuneCountInString(*in.Signature) > 40 || a.filtered(*in.Signature) {
			accountReply(w, nil, invalid("签名无效或超过40字。"))
			return
		}
		bio.Signature = *in.Signature
	}
	if in.Avatar != nil {
		if *in.Avatar != "" && !a.hero(*in.Avatar) {
			accountReply(w, nil, invalid("请选择已有武将头像。"))
			return
		}
		bio.Avatar = *in.Avatar
	}
	if in.Favorites != nil {
		if len(*in.Favorites) > 3 {
			accountReply(w, nil, invalid("最多收藏三名常用武将。"))
			return
		}
		set := map[string]bool{}
		for _, name := range *in.Favorites {
			if set[name] || !a.hero(name) {
				accountReply(w, nil, invalid("请选择不同的已有武将。"))
				return
			}
			set[name] = true
		}
		bio.Favorites = *in.Favorites
	}
	if in.Privacy != nil {
		bio.Privacy = *in.Privacy
	}
	v, _ := json.Marshal(bio)
	_, err = tx.Exec("UPDATE platform_accounts SET handle=?,renamed=?,bio=? WHERE uid=?", handle, renamed, string(v), c.UID)
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	a.writeProfile(w, c.UID)
}
func (a *accountService) settings(w http.ResponseWriter, r *http.Request) {
	c, err := a.identity(r)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	if r.Method == "PUT" || r.Method == "PATCH" {
		var in struct {
			Settings map[string]json.RawMessage `json:"settings"`
			UID      string                     `json:"uid,omitempty"`
		}
		if err := accountInput(w, r, &in); err != nil {
			accountReply(w, nil, err)
			return
		}
		if in.Settings == nil || len(in.Settings) > 64 {
			accountReply(w, nil, invalid("设置必须是最多64项的对象。"))
			return
		}
		for k := range in.Settings {
			if len(k) > 64 || strings.TrimSpace(k) == "" {
				accountReply(w, nil, invalid("无效的设置项。"))
				return
			}
		}
		body, _ := json.Marshal(in.Settings)
		if in.UID != "" && in.UID != c.UID {
			accountReply(w, nil, accountErr{409, "登录账号已切换。"})
			return
		}
		if r.Method == "PATCH" {
			var merged string
			err = a.db.QueryRow("UPDATE platform_accounts SET settings=json_patch(settings,?) WHERE uid=? AND (SELECT count(*) FROM json_each(json_patch(settings,?)))<=64 AND length(json_patch(settings,?))<=16384 RETURNING settings", string(body), c.UID, string(body), string(body)).Scan(&merged)
			if err == sql.ErrNoRows {
				err = invalid("合并后的设置超过上限。")
			}
			if err == nil {
				err = json.Unmarshal([]byte(merged), &in.Settings)
			}
		} else {
			_, err = a.db.Exec("UPDATE platform_accounts SET settings=? WHERE uid=?", string(body), c.UID)
		}
		accountReply(w, in, err)
		return
	}
	var s string
	err = a.db.QueryRow("SELECT settings FROM platform_accounts WHERE uid=?", c.UID).Scan(&s)
	accountReply(w, map[string]json.RawMessage{"settings": json.RawMessage(s)}, err)
}
func (a *accountService) devices(w http.ResponseWriter, r *http.Request) {
	c, err := a.identity(r)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	rows, err := a.db.Query("SELECT id,device,ip,seen FROM platform_sessions WHERE uid=? AND expires>? ORDER BY seen DESC,id", c.UID, a.clock().Unix())
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	defer rows.Close()
	type device struct {
		ID      string `json:"id"`
		Device  string `json:"device"`
		IP      string `json:"ip"`
		Seen    int64  `json:"lastSeen"`
		Current bool   `json:"current"`
	}
	items := []device{}
	for rows.Next() {
		var d device
		if err = rows.Scan(&d.ID, &d.Device, &d.IP, &d.Seen); err != nil {
			break
		}
		d.Current = c.ID == d.ID
		items = append(items, d)
	}
	if err == nil {
		err = rows.Err()
	}
	accountReply(w, map[string]any{"devices": items}, err)
}
func (a *accountService) dropDevice(w http.ResponseWriter, r *http.Request) {
	if !sameOrigin(r) {
		accountReply(w, nil, accountErr{403, "请求来源无效。"})
		return
	}
	c, err := a.identity(r)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	id := r.PathValue("id")
	res, err := a.db.Exec("DELETE FROM platform_sessions WHERE id=? AND uid=?", id, c.UID)
	if err == nil {
		n, e := res.RowsAffected()
		if e != nil {
			err = e
		} else if n != 1 {
			err = accountErr{404, "未找到这台设备。"}
		}
	}
	if err == nil && id == c.ID {
		clearAccountCookies(w, r)
	}
	accountReply(w, map[string]bool{"ok": true}, err)
}
func (a *accountService) changeEmail(w http.ResponseWriter, r *http.Request) {
	c, err := a.identity(r)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	var in struct{ Email, OldCode, NewCode string }
	if err = accountInput(w, r, &in); err != nil {
		accountReply(w, nil, err)
		return
	}
	email, err := a.email(in.Email)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	defer tx.Rollback()
	var old string
	if err = tx.QueryRow("SELECT email FROM platform_accounts WHERE uid=?", c.UID).Scan(&old); err != nil {
		accountReply(w, nil, err)
		return
	}
	if old == email {
		accountReply(w, nil, invalid("新邮箱与原邮箱相同。"))
		return
	}
	var busy bool
	if err = tx.QueryRow("SELECT EXISTS(SELECT 1 FROM platform_accounts WHERE email=?)", email).Scan(&busy); err != nil {
		accountReply(w, nil, err)
		return
	}
	if busy {
		accountReply(w, nil, accountErr{409, "此邮箱无法绑定。"})
		return
	}
	if err = a.verifyCode(tx, old, "old-email:"+c.UID, in.OldCode); err == nil {
		err = a.verifyCode(tx, email, "new-email:"+c.UID, in.NewCode)
	}
	if err != nil {
		accountReply(w, nil, checkCodes(tx, err))
		return
	}
	_, err = tx.Exec("UPDATE platform_accounts SET email=? WHERE uid=?", email, c.UID)
	if err == nil {
		_, err = tx.Exec("DELETE FROM platform_email_codes WHERE email IN (?,?)", old, email)
	}
	if err == nil {
		_, err = tx.Exec("DELETE FROM platform_sessions WHERE uid=? AND id<>?", c.UID, c.ID)
	}
	if err == nil {
		err = tx.Commit()
	}
	accountReply(w, map[string]bool{"ok": true}, err)
}
func (a *accountService) deleteAccount(w http.ResponseWriter, r *http.Request) {
	c, err := a.identity(r)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	var in struct{ Password string }
	if err = accountInput(w, r, &in); err != nil {
		accountReply(w, nil, err)
		return
	}
	var stored, salt []byte
	if err = a.db.QueryRow("SELECT password,salt FROM platform_accounts WHERE uid=?", c.UID).Scan(&stored, &salt); err != nil {
		accountReply(w, nil, err)
		return
	}
	attempt, err := a.password(r.Context(), in.Password, salt)
	if err != nil {
		accountReply(w, nil, err)
		return
	}
	if !hmac.Equal(stored, attempt) {
		accountReply(w, nil, denied())
		return
	}
	var at int64
	err = a.db.QueryRow("UPDATE platform_accounts SET delete_at=CASE WHEN delete_at=0 THEN ? ELSE delete_at END WHERE uid=? AND password=? RETURNING delete_at", a.clock().Unix()+7*86400, c.UID, stored).Scan(&at)
	if err == sql.ErrNoRows {
		err = denied()
	}
	accountReply(w, map[string]int64{"deleteAt": at}, err)
}
func (a *accountService) cancelDeletion(w http.ResponseWriter, r *http.Request) {
	if !sameOrigin(r) {
		accountReply(w, nil, accountErr{403, "请求来源无效。"})
		return
	}
	c, err := a.identity(r)
	if err == nil {
		_, err = a.db.Exec("UPDATE platform_accounts SET delete_at=0 WHERE uid=? AND deleted=0 AND delete_at>?", c.UID, a.clock().Unix())
	}
	accountReply(w, map[string]bool{"ok": true}, err)
}
