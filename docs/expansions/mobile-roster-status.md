# 移动版名册对照状态

本文件只记录本地离线对照。官方快照来自 `docs/expansions/mobile-official-catalogue.json`；本命令不联网、不重抓、不修改官方图鉴。

- 判定单位：官方稳定 ID + 官方显式模式 + 势力 + 完整印刷技能名。
- 官方同名条目按官方 ID 独立处理，不按名称合并；同名本身不构成已实现证据。
- `confirmed`：仅当官方 ID 与本产品可玩身份单位的官方稳定 ID 一致，且势力、完整技能集合一致。官方显示名中的“·”等分隔符不作为版本差异。
- `version_pending`：同名、同技能或其他可复核候选，但缺少官方稳定 ID 或版本/技能不完全一致，需人工核版。
- `unverified`：不可适配或字段不足（未支持的势力/模式、ID 冲突、同名候选歧义），不强行匹配。
- `unmatched`：逐条判定后没有候选；不是“官方总数减已匹配”的绝对减法。
- **本轮发布证明恒为 0**：官网收录不证明本产品已实现或已上线。
- 官方快照中缺详情页的条目未计入对照，数量与例子见下方。

复现：`node --import tsx scripts/audit-mobile-roster.ts`；持久化：`node --import tsx scripts/audit-mobile-roster.ts --write`。

<!-- generated: mobile-roster-status -->

## 自动对照结果（2026-12-11T00:08:25.059Z）

- 官方快照：`docs/expansions/mobile-official-catalogue.json`
- 快照采集时间：2026-12-11T08:03:55+08:00
- 官方总表去重 ID：593
- 官方条目：591
- 快照缺口：2（ID 653 朱绩、ID 659 马腾；未计入对照）
- 产品单位：身份 138（含官方稳定 ID 53）、国战 60
- **本轮发布证明：0**。官网收录不等于本产品已实现或已上线。

| 状态 | 数量 |
| --- | ---: |
| 可确证匹配 `confirmed` | 53 |
| 待核版 `version_pending` | 91 |
| 未核实 `unverified` | 1 |
| 未匹配 `unmatched` | 446 |

| 模式 | 可确证匹配 | 待核版 | 未核实 | 未匹配 |
| --- | ---: | ---: | ---: | ---: |
| 身份 | 53 | 83 | 1 | 454 |
| 国战 | 0 | 48 | 0 | 68 |

### 原因分布

| 原因 | 数量 |
| --- | ---: |
| `no_candidate` | 446 |
| `name_and_skills_match_without_official_id` | 82 |
| `official_id_and_skills` | 28 |
| `official_id_and_skills_name_variant` | 25 |
| `guozhan_match_without_official_id` | 8 |
| `same_name_skills_differ` | 1 |
| `unsupported_faction` | 1 |

### 例子

**可确证匹配 `confirmed`**

- ID 75 陈琳（魏，身份）reason=official_id_and_skills，matched=身份:75
- ID 134 界·法正（蜀，身份）reason=official_id_and_skills_name_variant，matched=身份:134 (名册:界法正)
- ID 83 曹昂（魏，身份）reason=official_id_and_skills，matched=身份:83
- ID 101 曹植（魏，身份）reason=official_id_and_skills，matched=身份:101
- ID 102 高顺（群，身份）reason=official_id_and_skills，matched=身份:102

**待核版 `version_pending`**

- ID 1 刘备（蜀，身份+国战）reason=name_and_skills_match_without_official_id，matched=身份
- ID 82 乐进（魏，身份+国战）reason=guozhan_match_without_official_id，matched=国战
- ID 151 袁术（群，身份）reason=same_name_skills_differ，matched=身份
- ID 2 关羽（蜀，身份+国战）reason=name_and_skills_match_without_official_id，matched=身份
- ID 3 张飞（蜀，身份+国战）reason=name_and_skills_match_without_official_id，matched=身份

**未核实 `unverified`**

- ID 698 魔曹植（魔，身份）reason=unsupported_faction

**未匹配 `unmatched`**

- ID 37 卧龙诸葛（蜀，身份+国战）reason=no_candidate
- ID 58 孙茹（吴，身份）reason=no_candidate
- ID 59 凌操（吴，身份）reason=no_candidate
- ID 60 伏完（群，身份）reason=no_candidate
- ID 61 刘协（群，身份）reason=no_candidate

未匹配数量不是“官方总数减已匹配”的绝对值；每一行由分类器独立判定。

复现：`node --import tsx scripts/audit-mobile-roster.ts`。只读本地快照，不联网、不重抓、不改官方图鉴。
