# 移动版武将扩展 · 2026 年 12 月 24 日

**想指定一名武将上场**，请新建「经典身份」「八人军争」或「纯标准身份」房，选择「武将版本 → 移动版」和「选将方式 → 全武将自由选将」。轮到你选将时，用姓名或技能搜索。主公先选，其他人按座次选择，每张将牌只能由一席锁定。

**只想查技能**，请在「武将图鉴」选择「移动版」，再选「全部身份武将」「国战 · 四势力双将」或「单挑擂台」。同名武将可能有多张牌，查阅时请对照玩法、编号和技能。例如，身份场搜「陈武董袭」可见 #323「陈武董袭·旧」和 #423「陈武董袭」，国战 #323 仍显示「陈武董袭」。

[新增名单](#按玩法查新增武将) · [交互与版本差异](#交互与版本差异) · [未开放的条目](#未开放的条目) · [验收记录](#怎样核查一名武将) · [正式服实测](#正式服七种玩法实测)

## 各玩法能选多少将

下表按本次更新前后的移动版完整将池统计。房主限定单包、已有武将被锁定，或玩法采用随机轮选时，实际可选项会更少。

| 玩法 | 更新前 | 新增 | 更新后 | 每局怎样选 |
| --- | ---: | ---: | ---: | --- |
| 身份、军八、纯标准身份 | 230 | +321 | 551 | 可自由选将或抽选 |
| 统率三军 | 233 | +321 | 554 | 从全池抽取 16 将轮选 |
| 国战 | 39 | +34 | 73 | 每席四选二 |
| 单挑擂台 | 21 | +3 | 24 | 从全池抽取 10 将轮选 |

**本次新增 358 个玩法版本**，包括身份 321、国战 34 和单挑专属 3。统率三军共用新增身份将，不重复计数。官方图鉴中有 **556 / 593** 个编号能在至少一种玩法上场。另有 [37 个编号尚无任何可玩版本](#尚未在任何玩法开放的-37-个编号)。

每张同玩法、同版本的武将牌算一个「印次」。同一编号的身份和国战分别计印次，计算图鉴覆盖时只计一次。

- 身份池的 551 张包括 547 张图鉴印次和原有的 4 张墨阵原创将（魔吕布、魔貂蝉、魔司马懿、魔孙权）。新加入的魔曹植 #698 有独立图鉴编号。
- 国战的 73 张包括 69 张有图鉴编号的印次和 4 张按公告登记的印次。此次新增 30 张有图鉴编号的印次和这 4 张公告印次。
- 单挑的 24 张包括原有的 21 张和新增的 3 张专属将。统率三军的 554 张包括 551 张身份将和 3 张额外国战明将。

[身份和统率三军将池](../../game/catalog.ts) · [国战将池](../../game/kingdoms-catalog.ts) · [单挑将池](../../game/ranked-pool.ts) · [轮选与布阵](../../game/competition.ts)

- 「经典身份」中的「经典」是玩法名。武将版本另选，纯标准身份仍用 108 张牌，经典身份和军八均用 160 张牌。标准抽选想覆盖全部新增身份将时，选「扩展武将 → 全部已开放身份武将」。
- 「统率三军」选择「全部武将（含国战明将）」时，额外的三张始终是国战关羽、国战黄月英、国战许褚。它们明置单将上场，使用单将体力，不启用国战双将。
- 「经典国战」按移动版国战名单发四张私有候选，从中搭配同势力主副将。界将不能和同名原将自配。主将技、副将技按所在位置生效。例见[国战主副将攻略](https://www.sanguosha.cn/pc/guide-info-96.html)。阴阳鱼来源见[国战资料对照](mobile-kingdom-notices.json)和[逐将验收](mobile-coverage.json)，`local_only` 表示沿用墨阵已有数值。
- 「单挑擂台」两人轮选十张，私下排定首发和两位替补。建房时明确选「移动版」。未传版本的旧单挑请求仍按经典版处理。「欢乐成双」固定使用经典版。[房间设置](../../server/room.ts) · [建房界面](../../app/game-ui/dialog.tsx)
- 新开移动版对局用 `poolRevision=2`。旧对局缺少此字段时，身份、国战及单挑选将按旧池处理。不要用新将池的顺序反推旧牌谱。[开局处理](../../game/engine.ts) · [国战抽选](../../game/kingdoms.ts)

## 按玩法查新增武将

点击姓名打开移动版官方详情。编号沿用[官方图鉴](https://www.sanguosha.cn/pc/hero-list.html)。下列分包是墨阵的筛选项，点开即可查看新增名单。官方详情遇到同名异版时，按编号和玩法定位。每个编号的技能名与验证状态详见[逐将验收](mobile-coverage.md)。

### 身份与军八

<details>
<summary>一将成名2013 · 新增 5 将</summary>

[简雍 #127](https://www.sanguosha.cn/pc/hero-detail-127.html)、[刘封 #128](https://www.sanguosha.cn/pc/hero-detail-128.html)、[虞翻 #130](https://www.sanguosha.cn/pc/hero-detail-130.html)、[朱然 #131](https://www.sanguosha.cn/pc/hero-detail-131.html)、[伏皇后 #132](https://www.sanguosha.cn/pc/hero-detail-132.html)。

</details>

<details>
<summary>一将成名2014 · 新增 6 将</summary>

[曹真 #174](https://www.sanguosha.cn/pc/hero-detail-174.html)、[韩浩史涣 #175](https://www.sanguosha.cn/pc/hero-detail-175.html)、[张松 #179](https://www.sanguosha.cn/pc/hero-detail-179.html)、[孙鲁班 #180](https://www.sanguosha.cn/pc/hero-detail-180.html)、[朱桓 #181](https://www.sanguosha.cn/pc/hero-detail-181.html)、[蔡夫人 #184](https://www.sanguosha.cn/pc/hero-detail-184.html)。

</details>

<details>
<summary>一将成名2016 · 新增 8 将</summary>

[孙乾 #216](https://www.sanguosha.cn/pc/hero-detail-216.html)、[郭皇后 #217](https://www.sanguosha.cn/pc/hero-detail-217.html)、[李严 #218](https://www.sanguosha.cn/pc/hero-detail-218.html)、[刘虞 #220](https://www.sanguosha.cn/pc/hero-detail-220.html)、[岑昏 #221](https://www.sanguosha.cn/pc/hero-detail-221.html)、[孙资刘放 #222](https://www.sanguosha.cn/pc/hero-detail-222.html)、[黄皓 #223](https://www.sanguosha.cn/pc/hero-detail-223.html)、[张让 #224](https://www.sanguosha.cn/pc/hero-detail-224.html)。

</details>

<details>
<summary>原创设计2017 · 新增 6 将</summary>

[辛宪英 #225](https://www.sanguosha.cn/pc/hero-detail-225.html)、[吴苋 #226](https://www.sanguosha.cn/pc/hero-detail-226.html)、[徐氏 #227](https://www.sanguosha.cn/pc/hero-detail-227.html)、[曹节 #228](https://www.sanguosha.cn/pc/hero-detail-228.html)、[嵇康 #229](https://www.sanguosha.cn/pc/hero-detail-229.html)、[薛综 #231](https://www.sanguosha.cn/pc/hero-detail-231.html)。

</details>

<details>
<summary>界限突破 · 新增 58 将</summary>

[界袁术 #63](https://www.sanguosha.cn/pc/hero-detail-63.html)、[界马岱 #116](https://www.sanguosha.cn/pc/hero-detail-116.html)、[界王异 #136](https://www.sanguosha.cn/pc/hero-detail-136.html)、[界周泰 #147](https://www.sanguosha.cn/pc/hero-detail-147.html)、[界于吉 #148](https://www.sanguosha.cn/pc/hero-detail-148.html)、[界张角 #149](https://www.sanguosha.cn/pc/hero-detail-149.html)、[界刘备 #152](https://www.sanguosha.cn/pc/hero-detail-152.html)、[界黄月英 #233](https://www.sanguosha.cn/pc/hero-detail-233.html)、[界孙尚香 #236](https://www.sanguosha.cn/pc/hero-detail-236.html)、[界伊籍 #257](https://www.sanguosha.cn/pc/hero-detail-257.html)。

[界庞德 #267](https://www.sanguosha.cn/pc/hero-detail-267.html)、[界庞统 #268](https://www.sanguosha.cn/pc/hero-detail-268.html)、[界颜良文丑 #269](https://www.sanguosha.cn/pc/hero-detail-269.html)、[界袁绍 #270](https://www.sanguosha.cn/pc/hero-detail-270.html)、[界徐晃 #275](https://www.sanguosha.cn/pc/hero-detail-275.html)、[界孟获 #276](https://www.sanguosha.cn/pc/hero-detail-276.html)、[界祝融 #277](https://www.sanguosha.cn/pc/hero-detail-277.html)、[界曹丕 #282](https://www.sanguosha.cn/pc/hero-detail-282.html)、[界孙坚 #283](https://www.sanguosha.cn/pc/hero-detail-283.html)、[界姜维 #291](https://www.sanguosha.cn/pc/hero-detail-291.html)。

[界蔡文姬 #292](https://www.sanguosha.cn/pc/hero-detail-292.html)、[界左慈 #294](https://www.sanguosha.cn/pc/hero-detail-294.html)、[界孙策 #295](https://www.sanguosha.cn/pc/hero-detail-295.html)、[界张昭张纮 #296](https://www.sanguosha.cn/pc/hero-detail-296.html)、[界刘禅 #297](https://www.sanguosha.cn/pc/hero-detail-297.html)、[界黄忠 #307](https://www.sanguosha.cn/pc/hero-detail-307.html)、[界魏延 #308](https://www.sanguosha.cn/pc/hero-detail-308.html)、[界夏侯渊 #309](https://www.sanguosha.cn/pc/hero-detail-309.html)、[界曹仁 #310](https://www.sanguosha.cn/pc/hero-detail-310.html)、[界小乔 #311](https://www.sanguosha.cn/pc/hero-detail-311.html)。

[界韩当 #366](https://www.sanguosha.cn/pc/hero-detail-366.html)、[界程普 #367](https://www.sanguosha.cn/pc/hero-detail-367.html)、[界钟会 #368](https://www.sanguosha.cn/pc/hero-detail-368.html)、[界曹彰 #369](https://www.sanguosha.cn/pc/hero-detail-369.html)、[界步练师 #371](https://www.sanguosha.cn/pc/hero-detail-371.html)、[界公孙瓒 #381](https://www.sanguosha.cn/pc/hero-detail-381.html)、[界李儒 #383](https://www.sanguosha.cn/pc/hero-detail-383.html)、[界满宠 #384](https://www.sanguosha.cn/pc/hero-detail-384.html)、[界简雍 #385](https://www.sanguosha.cn/pc/hero-detail-385.html)、[界虞翻 #386](https://www.sanguosha.cn/pc/hero-detail-386.html)。

[界朱然 #389](https://www.sanguosha.cn/pc/hero-detail-389.html)、[界郭淮 #392](https://www.sanguosha.cn/pc/hero-detail-392.html)、[界潘璋马忠 #393](https://www.sanguosha.cn/pc/hero-detail-393.html)、[界伏皇后 #394](https://www.sanguosha.cn/pc/hero-detail-394.html)、[界陈群 #406](https://www.sanguosha.cn/pc/hero-detail-406.html)、[界周仓 #410](https://www.sanguosha.cn/pc/hero-detail-410.html)、[界顾雍 #432](https://www.sanguosha.cn/pc/hero-detail-432.html)、[界蔡夫人 #433](https://www.sanguosha.cn/pc/hero-detail-433.html)、[界孙鲁班 #434](https://www.sanguosha.cn/pc/hero-detail-434.html)、[界曹真 #435](https://www.sanguosha.cn/pc/hero-detail-435.html)。

[界孙休 #445](https://www.sanguosha.cn/pc/hero-detail-445.html)、[界沮授 #492](https://www.sanguosha.cn/pc/hero-detail-492.html)、[界全琮 #496](https://www.sanguosha.cn/pc/hero-detail-496.html)、[界吴懿 #503](https://www.sanguosha.cn/pc/hero-detail-503.html)、[界朱治 #505](https://www.sanguosha.cn/pc/hero-detail-505.html)、[界张嶷 #553](https://www.sanguosha.cn/pc/hero-detail-553.html)、[界朱桓 #564](https://www.sanguosha.cn/pc/hero-detail-564.html)、[界王基 #671](https://www.sanguosha.cn/pc/hero-detail-671.html)。

</details>

<details>
<summary>谋系列 · 新增 34 将</summary>

[谋徐晃 #441](https://www.sanguosha.cn/pc/hero-detail-441.html)、[谋杨婉 #452](https://www.sanguosha.cn/pc/hero-detail-452.html)、[谋周瑜 #500](https://www.sanguosha.cn/pc/hero-detail-500.html)、[谋甄姬 #501](https://www.sanguosha.cn/pc/hero-detail-501.html)、[谋貂蝉 #506](https://www.sanguosha.cn/pc/hero-detail-506.html)、[谋袁绍 #507](https://www.sanguosha.cn/pc/hero-detail-507.html)、[谋庞统 #508](https://www.sanguosha.cn/pc/hero-detail-508.html)、[谋刘备 #509](https://www.sanguosha.cn/pc/hero-detail-509.html)、[谋姜维 #510](https://www.sanguosha.cn/pc/hero-detail-510.html)、[谋法正 #511](https://www.sanguosha.cn/pc/hero-detail-511.html)。

[谋陈宫 #512](https://www.sanguosha.cn/pc/hero-detail-512.html)、[谋甘宁 #513](https://www.sanguosha.cn/pc/hero-detail-513.html)、[谋黄盖 #514](https://www.sanguosha.cn/pc/hero-detail-514.html)、[谋孙权 #552](https://www.sanguosha.cn/pc/hero-detail-552.html)、[谋大乔 #556](https://www.sanguosha.cn/pc/hero-detail-556.html)、[谋孟获 #557](https://www.sanguosha.cn/pc/hero-detail-557.html)、[谋孙策 #561](https://www.sanguosha.cn/pc/hero-detail-561.html)、[谋祝融 #565](https://www.sanguosha.cn/pc/hero-detail-565.html)、[谋卢植 #569](https://www.sanguosha.cn/pc/hero-detail-569.html)、[谋关羽 #572](https://www.sanguosha.cn/pc/hero-detail-572.html)。

[谋曹丕 #576](https://www.sanguosha.cn/pc/hero-detail-576.html)、[谋黄月英 #577](https://www.sanguosha.cn/pc/hero-detail-577.html)、[谋小乔 #578](https://www.sanguosha.cn/pc/hero-detail-578.html)、[谋夏侯惇 #583](https://www.sanguosha.cn/pc/hero-detail-583.html)、[谋公孙瓒 #587](https://www.sanguosha.cn/pc/hero-detail-587.html)、[谋韩当 #589](https://www.sanguosha.cn/pc/hero-detail-589.html)、[谋陆逊 #590](https://www.sanguosha.cn/pc/hero-detail-590.html)、[谋贾诩 #597](https://www.sanguosha.cn/pc/hero-detail-597.html)、[谋诸葛瑾 #598](https://www.sanguosha.cn/pc/hero-detail-598.html)、[谋郭淮 #607](https://www.sanguosha.cn/pc/hero-detail-607.html)。

[谋吕布 #613](https://www.sanguosha.cn/pc/hero-detail-613.html)、[谋张郃 #654](https://www.sanguosha.cn/pc/hero-detail-654.html)、[谋田豫 #656](https://www.sanguosha.cn/pc/hero-detail-656.html)、[谋郭攸之 #674](https://www.sanguosha.cn/pc/hero-detail-674.html)。

</details>

<details>
<summary>势系列 · 新增 22 将</summary>

[势太史慈 #600](https://www.sanguosha.cn/pc/hero-detail-600.html)、[势于吉 #610](https://www.sanguosha.cn/pc/hero-detail-610.html)、[势陈到 #617](https://www.sanguosha.cn/pc/hero-detail-617.html)、[势陆郁生 #619](https://www.sanguosha.cn/pc/hero-detail-619.html)、[势黄祖 #620](https://www.sanguosha.cn/pc/hero-detail-620.html)、[势张燕 #622](https://www.sanguosha.cn/pc/hero-detail-622.html)、[势田丰 #623](https://www.sanguosha.cn/pc/hero-detail-623.html)、[势国渊 #631](https://www.sanguosha.cn/pc/hero-detail-631.html)、[势辛宪英 #633](https://www.sanguosha.cn/pc/hero-detail-633.html)、[势鲁肃 #638](https://www.sanguosha.cn/pc/hero-detail-638.html)。

[势陈祗 #639](https://www.sanguosha.cn/pc/hero-detail-639.html)、[势钟会 #640](https://www.sanguosha.cn/pc/hero-detail-640.html)、[势王昶 #641](https://www.sanguosha.cn/pc/hero-detail-641.html)、[势桓阶 #644](https://www.sanguosha.cn/pc/hero-detail-644.html)、[势孙綝 #660](https://www.sanguosha.cn/pc/hero-detail-660.html)、[势孙峻 #661](https://www.sanguosha.cn/pc/hero-detail-661.html)、[势周瑜 #662](https://www.sanguosha.cn/pc/hero-detail-662.html)、[势曹真 #665](https://www.sanguosha.cn/pc/hero-detail-665.html)、[势小乔 #666](https://www.sanguosha.cn/pc/hero-detail-666.html)、[势贺齐 #670](https://www.sanguosha.cn/pc/hero-detail-670.html)。

[势赵云 #672](https://www.sanguosha.cn/pc/hero-detail-672.html)、[势陈群 #673](https://www.sanguosha.cn/pc/hero-detail-673.html)。

</details>

<details>
<summary>SP武将 · 新增 182 将</summary>

[孙茹 #58](https://www.sanguosha.cn/pc/hero-detail-58.html)、[刘协 #61](https://www.sanguosha.cn/pc/hero-detail-61.html)、[灵雎 #62](https://www.sanguosha.cn/pc/hero-detail-62.html)、[SP庞德 #67](https://www.sanguosha.cn/pc/hero-detail-67.html)、[SP马超 #69](https://www.sanguosha.cn/pc/hero-detail-69.html)、[SP贾诩 #72](https://www.sanguosha.cn/pc/hero-detail-72.html)、[SP曹仁 #73](https://www.sanguosha.cn/pc/hero-detail-73.html)、[SP蔡文姬 #74](https://www.sanguosha.cn/pc/hero-detail-74.html)、[关银屏 #77](https://www.sanguosha.cn/pc/hero-detail-77.html)、[大乔小乔 #79](https://www.sanguosha.cn/pc/hero-detail-79.html)。

[张星彩 #85](https://www.sanguosha.cn/pc/hero-detail-85.html)、[祖茂 #86](https://www.sanguosha.cn/pc/hero-detail-86.html)、[朱灵 #95](https://www.sanguosha.cn/pc/hero-detail-95.html)、[孙鲁育 #96](https://www.sanguosha.cn/pc/hero-detail-96.html)、[文聘 #97](https://www.sanguosha.cn/pc/hero-detail-97.html)、[孙皓 #98](https://www.sanguosha.cn/pc/hero-detail-98.html)、[袁术 #151](https://www.sanguosha.cn/pc/hero-detail-151.html)、[张鲁 #196](https://www.sanguosha.cn/pc/hero-detail-196.html)、[士燮 #197](https://www.sanguosha.cn/pc/hero-detail-197.html)、[蹋顿 #198](https://www.sanguosha.cn/pc/hero-detail-198.html)。

[严白虎 #199](https://www.sanguosha.cn/pc/hero-detail-199.html)、[关索 #200](https://www.sanguosha.cn/pc/hero-detail-200.html)、[王朗 #201](https://www.sanguosha.cn/pc/hero-detail-201.html)、[司马朗 #202](https://www.sanguosha.cn/pc/hero-detail-202.html)、[SP黄月英 #203](https://www.sanguosha.cn/pc/hero-detail-203.html)、[步骘 #205](https://www.sanguosha.cn/pc/hero-detail-205.html)、[董白 #208](https://www.sanguosha.cn/pc/hero-detail-208.html)、[赵襄 #209](https://www.sanguosha.cn/pc/hero-detail-209.html)、[贺齐 #210](https://www.sanguosha.cn/pc/hero-detail-210.html)、[阚泽 #212](https://www.sanguosha.cn/pc/hero-detail-212.html)。

[王允 #213](https://www.sanguosha.cn/pc/hero-detail-213.html)、[潘濬 #240](https://www.sanguosha.cn/pc/hero-detail-240.html)、[赵统赵广 #241](https://www.sanguosha.cn/pc/hero-detail-241.html)、[董允 #242](https://www.sanguosha.cn/pc/hero-detail-242.html)、[吕虔 #243](https://www.sanguosha.cn/pc/hero-detail-243.html)、[sp庞统 #244](https://www.sanguosha.cn/pc/hero-detail-244.html)、[sp太史慈 #245](https://www.sanguosha.cn/pc/hero-detail-245.html)、[鲁芝 #246](https://www.sanguosha.cn/pc/hero-detail-246.html)、[张梁 #248](https://www.sanguosha.cn/pc/hero-detail-248.html)、[刘琦 #256](https://www.sanguosha.cn/pc/hero-detail-256.html)。

[郭汜 #260](https://www.sanguosha.cn/pc/hero-detail-260.html)、[徐荣 #261](https://www.sanguosha.cn/pc/hero-detail-261.html)、[SP司马昭 #265](https://www.sanguosha.cn/pc/hero-detail-265.html)、[王元姬 #266](https://www.sanguosha.cn/pc/hero-detail-266.html)、[张济 #273](https://www.sanguosha.cn/pc/hero-detail-273.html)、[严畯 #278](https://www.sanguosha.cn/pc/hero-detail-278.html)、[杜畿 #279](https://www.sanguosha.cn/pc/hero-detail-279.html)、[鲍三娘 #280](https://www.sanguosha.cn/pc/hero-detail-280.html)、[卑弥呼 #281](https://www.sanguosha.cn/pc/hero-detail-281.html)、[吕岱 #285](https://www.sanguosha.cn/pc/hero-detail-285.html)。

[审配 #289](https://www.sanguosha.cn/pc/hero-detail-289.html)、[胡金定 #298](https://www.sanguosha.cn/pc/hero-detail-298.html)、[诸葛果 #302](https://www.sanguosha.cn/pc/hero-detail-302.html)、[曹纯 #303](https://www.sanguosha.cn/pc/hero-detail-303.html)、[祢衡 #304](https://www.sanguosha.cn/pc/hero-detail-304.html)、[陶谦 #305](https://www.sanguosha.cn/pc/hero-detail-305.html)、[刘晔 #306](https://www.sanguosha.cn/pc/hero-detail-306.html)、[庞德公 #312](https://www.sanguosha.cn/pc/hero-detail-312.html)、[司马徽 #313](https://www.sanguosha.cn/pc/hero-detail-313.html)、[田丰 #318](https://www.sanguosha.cn/pc/hero-detail-318.html)。

[蒋琬费祎 #320](https://www.sanguosha.cn/pc/hero-detail-320.html)、[陈武董袭·旧 #323](https://www.sanguosha.cn/pc/hero-detail-323.html)、[神太史慈 #332](https://www.sanguosha.cn/pc/hero-detail-332.html)、[卞夫人 #334](https://www.sanguosha.cn/pc/hero-detail-334.html)、[孔融 #335](https://www.sanguosha.cn/pc/hero-detail-335.html)、[张琪瑛 #349](https://www.sanguosha.cn/pc/hero-detail-349.html)、[许贡 #350](https://www.sanguosha.cn/pc/hero-detail-350.html)、[张恭 #351](https://www.sanguosha.cn/pc/hero-detail-351.html)、[吕凯 #352](https://www.sanguosha.cn/pc/hero-detail-352.html)、[卫温诸葛直 #353](https://www.sanguosha.cn/pc/hero-detail-353.html)。

[贾逵 #355](https://www.sanguosha.cn/pc/hero-detail-355.html)、[杨彪 #359](https://www.sanguosha.cn/pc/hero-detail-359.html)、[陈登 #360](https://www.sanguosha.cn/pc/hero-detail-360.html)、[董承 #361](https://www.sanguosha.cn/pc/hero-detail-361.html)、[杨仪 #362](https://www.sanguosha.cn/pc/hero-detail-362.html)、[邓芝 #373](https://www.sanguosha.cn/pc/hero-detail-373.html)、[郑玄 #374](https://www.sanguosha.cn/pc/hero-detail-374.html)、[星张辽 #375](https://www.sanguosha.cn/pc/hero-detail-375.html)、[星甘宁 #376](https://www.sanguosha.cn/pc/hero-detail-376.html)、[星徐晃 #377](https://www.sanguosha.cn/pc/hero-detail-377.html)。

[星张郃 #378](https://www.sanguosha.cn/pc/hero-detail-378.html)、[苏飞 #379](https://www.sanguosha.cn/pc/hero-detail-379.html)、[傅肜 #380](https://www.sanguosha.cn/pc/hero-detail-380.html)、[丁原 #382](https://www.sanguosha.cn/pc/hero-detail-382.html)、[司马师 #387](https://www.sanguosha.cn/pc/hero-detail-387.html)、[羊徽瑜 #388](https://www.sanguosha.cn/pc/hero-detail-388.html)、[胡车儿 #390](https://www.sanguosha.cn/pc/hero-detail-390.html)、[公孙康 #391](https://www.sanguosha.cn/pc/hero-detail-391.html)、[王粲 #395](https://www.sanguosha.cn/pc/hero-detail-395.html)、[辛毗 #403](https://www.sanguosha.cn/pc/hero-detail-403.html)。

[吴景 #404](https://www.sanguosha.cn/pc/hero-detail-404.html)、[王甫赵累 #407](https://www.sanguosha.cn/pc/hero-detail-407.html)、[周处 #408](https://www.sanguosha.cn/pc/hero-detail-408.html)、[周群 #409](https://www.sanguosha.cn/pc/hero-detail-409.html)、[羊祜 #411](https://www.sanguosha.cn/pc/hero-detail-411.html)、[华歆 #412](https://www.sanguosha.cn/pc/hero-detail-412.html)、[许靖 #413](https://www.sanguosha.cn/pc/hero-detail-413.html)、[蔡贞姬 #414](https://www.sanguosha.cn/pc/hero-detail-414.html)、[向宠 #415](https://www.sanguosha.cn/pc/hero-detail-415.html)、[刘璋 #416](https://www.sanguosha.cn/pc/hero-detail-416.html)。

[张仲景 #417](https://www.sanguosha.cn/pc/hero-detail-417.html)、[张温 #418](https://www.sanguosha.cn/pc/hero-detail-418.html)、[谯周 #419](https://www.sanguosha.cn/pc/hero-detail-419.html)、[文鸯 #420](https://www.sanguosha.cn/pc/hero-detail-420.html)、[袁涣 #421](https://www.sanguosha.cn/pc/hero-detail-421.html)、[宗预 #422](https://www.sanguosha.cn/pc/hero-detail-422.html)、[陈武董袭 #423](https://www.sanguosha.cn/pc/hero-detail-423.html)、[花鬘 #424](https://www.sanguosha.cn/pc/hero-detail-424.html)、[孙翊 #425](https://www.sanguosha.cn/pc/hero-detail-425.html)、[高览 #426](https://www.sanguosha.cn/pc/hero-detail-426.html)。

[崔琰 #428](https://www.sanguosha.cn/pc/hero-detail-428.html)、[蒋琬改 #429](https://www.sanguosha.cn/pc/hero-detail-429.html)、[蒋钦 #430](https://www.sanguosha.cn/pc/hero-detail-430.html)、[阎圃 #431](https://www.sanguosha.cn/pc/hero-detail-431.html)、[星黄忠 #436](https://www.sanguosha.cn/pc/hero-detail-436.html)、[毛玠 #437](https://www.sanguosha.cn/pc/hero-detail-437.html)、[王双 #438](https://www.sanguosha.cn/pc/hero-detail-438.html)、[谋刘赪 #440](https://www.sanguosha.cn/pc/hero-detail-440.html)、[谋吕蒙 #442](https://www.sanguosha.cn/pc/hero-detail-442.html)、[谋于禁 #443](https://www.sanguosha.cn/pc/hero-detail-443.html)。

[谋黄忠 #444](https://www.sanguosha.cn/pc/hero-detail-444.html)、[谋华雄 #446](https://www.sanguosha.cn/pc/hero-detail-446.html)、[张昌蒲 #448](https://www.sanguosha.cn/pc/hero-detail-448.html)、[傅佥 #472](https://www.sanguosha.cn/pc/hero-detail-472.html)、[阮慧 #473](https://www.sanguosha.cn/pc/hero-detail-473.html)、[谋孙尚香 #493](https://www.sanguosha.cn/pc/hero-detail-493.html)、[王濬 #495](https://www.sanguosha.cn/pc/hero-detail-495.html)、[谋夏侯氏 #497](https://www.sanguosha.cn/pc/hero-detail-497.html)、[裴秀 #504](https://www.sanguosha.cn/pc/hero-detail-504.html)、[杨阜 #555](https://www.sanguosha.cn/pc/hero-detail-555.html)。

[牵招 #558](https://www.sanguosha.cn/pc/hero-detail-558.html)、[濮阳兴 #559](https://www.sanguosha.cn/pc/hero-detail-559.html)、[郭女王 #562](https://www.sanguosha.cn/pc/hero-detail-562.html)、[星魏延 #563](https://www.sanguosha.cn/pc/hero-detail-563.html)、[阎象 #566](https://www.sanguosha.cn/pc/hero-detail-566.html)、[星周不疑 #567](https://www.sanguosha.cn/pc/hero-detail-567.html)、[神华佗 #568](https://www.sanguosha.cn/pc/hero-detail-568.html)、[鲍信 #570](https://www.sanguosha.cn/pc/hero-detail-570.html)、[胡班 #573](https://www.sanguosha.cn/pc/hero-detail-573.html)、[陈珪 #574](https://www.sanguosha.cn/pc/hero-detail-574.html)。

[木鹿大王 #579](https://www.sanguosha.cn/pc/hero-detail-579.html)、[霍峻 #580](https://www.sanguosha.cn/pc/hero-detail-580.html)、[神鲁肃 #581](https://www.sanguosha.cn/pc/hero-detail-581.html)、[司马孚 #588](https://www.sanguosha.cn/pc/hero-detail-588.html)、[来敏 #591](https://www.sanguosha.cn/pc/hero-detail-591.html)、[张奋 #593](https://www.sanguosha.cn/pc/hero-detail-593.html)、[文钦 #594](https://www.sanguosha.cn/pc/hero-detail-594.html)、[SP甄姬 #595](https://www.sanguosha.cn/pc/hero-detail-595.html)、[贾充 #596](https://www.sanguosha.cn/pc/hero-detail-596.html)、[星董卓 #601](https://www.sanguosha.cn/pc/hero-detail-601.html)。

[王经 #603](https://www.sanguosha.cn/pc/hero-detail-603.html)、[友庞统 #605](https://www.sanguosha.cn/pc/hero-detail-605.html)、[清河公主 #608](https://www.sanguosha.cn/pc/hero-detail-608.html)、[娄圭 #609](https://www.sanguosha.cn/pc/hero-detail-609.html)、[杨弘 #611](https://www.sanguosha.cn/pc/hero-detail-611.html)、[张布 #612](https://www.sanguosha.cn/pc/hero-detail-612.html)、[吴珂 #614](https://www.sanguosha.cn/pc/hero-detail-614.html)、[孙韶 #616](https://www.sanguosha.cn/pc/hero-detail-616.html)、[庞羲 #618](https://www.sanguosha.cn/pc/hero-detail-618.html)、[笮融 #621](https://www.sanguosha.cn/pc/hero-detail-621.html)。

[乐就 #630](https://www.sanguosha.cn/pc/hero-detail-630.html)、[SP曹操 #632](https://www.sanguosha.cn/pc/hero-detail-632.html)、[孟达 #634](https://www.sanguosha.cn/pc/hero-detail-634.html)、[蒋济 #635](https://www.sanguosha.cn/pc/hero-detail-635.html)、[玄毌丘俭 #636](https://www.sanguosha.cn/pc/hero-detail-636.html)、[SP于禁 #642](https://www.sanguosha.cn/pc/hero-detail-642.html)、[张既 #646](https://www.sanguosha.cn/pc/hero-detail-646.html)、[骥张辽 #647](https://www.sanguosha.cn/pc/hero-detail-647.html)、[骥乐进 #649](https://www.sanguosha.cn/pc/hero-detail-649.html)、[星法正 #650](https://www.sanguosha.cn/pc/hero-detail-650.html)。

[国战于禁 #655](https://www.sanguosha.cn/pc/hero-detail-655.html)、[神马超 #657](https://www.sanguosha.cn/pc/hero-detail-657.html)、[彻里吉 #658](https://www.sanguosha.cn/pc/hero-detail-658.html)、[界周妃 #663](https://www.sanguosha.cn/pc/hero-detail-663.html)、[星王朗 #664](https://www.sanguosha.cn/pc/hero-detail-664.html)、[界严颜 #667](https://www.sanguosha.cn/pc/hero-detail-667.html)、[崔琰毛玠 #668](https://www.sanguosha.cn/pc/hero-detail-668.html)、[司马伷 #669](https://www.sanguosha.cn/pc/hero-detail-669.html)、[邴原 #675](https://www.sanguosha.cn/pc/hero-detail-675.html)、[苏越 #691](https://www.sanguosha.cn/pc/hero-detail-691.html)。

[星马岱 #692](https://www.sanguosha.cn/pc/hero-detail-692.html)、[魔曹植 #698](https://www.sanguosha.cn/pc/hero-detail-698.html)。

</details>

### 国战

| 势力 | 本次新增的图鉴印次 |
| --- | --- |
| 魏 | [夏侯渊 #28](https://www.sanguosha.cn/pc/hero-detail-28.html)、[典韦 #34](https://www.sanguosha.cn/pc/hero-detail-34.html)、[曹丕 #43](https://www.sanguosha.cn/pc/hero-detail-43.html)、[邓艾 #51](https://www.sanguosha.cn/pc/hero-detail-51.html)、[荀攸 #113](https://www.sanguosha.cn/pc/hero-detail-113.html)、[界司马懿 #165](https://www.sanguosha.cn/pc/hero-detail-165.html)、[李典 #170](https://www.sanguosha.cn/pc/hero-detail-170.html)、[臧霸 #321](https://www.sanguosha.cn/pc/hero-detail-321.html) |
| 蜀 | [黄忠 #26](https://www.sanguosha.cn/pc/hero-detail-26.html)、[姜维 #52](https://www.sanguosha.cn/pc/hero-detail-52.html)、[马谡 #106](https://www.sanguosha.cn/pc/hero-detail-106.html)、[界刘备 #152](https://www.sanguosha.cn/pc/hero-detail-152.html)、[界魏延 #308](https://www.sanguosha.cn/pc/hero-detail-308.html)、[甘夫人 #314](https://www.sanguosha.cn/pc/hero-detail-314.html)、[蒋琬费祎 #320](https://www.sanguosha.cn/pc/hero-detail-320.html)、[糜夫人 #322](https://www.sanguosha.cn/pc/hero-detail-322.html) |
| 吴 | [甘宁 #9](https://www.sanguosha.cn/pc/hero-detail-9.html)、[孙策 #54](https://www.sanguosha.cn/pc/hero-detail-54.html)、[丁奉 #87](https://www.sanguosha.cn/pc/hero-detail-87.html)、[界周泰 #147](https://www.sanguosha.cn/pc/hero-detail-147.html)、[界周瑜 #161](https://www.sanguosha.cn/pc/hero-detail-161.html)、[界小乔 #311](https://www.sanguosha.cn/pc/hero-detail-311.html)、[陈武董袭 #323](https://www.sanguosha.cn/pc/hero-detail-323.html)、[蒋钦 #325](https://www.sanguosha.cn/pc/hero-detail-325.html)、[吕范 #327](https://www.sanguosha.cn/pc/hero-detail-327.html) |
| 群 | [潘凤 #88](https://www.sanguosha.cn/pc/hero-detail-88.html)、[何太后 #92](https://www.sanguosha.cn/pc/hero-detail-92.html)、[纪灵 #317](https://www.sanguosha.cn/pc/hero-detail-317.html)、[田丰 #318](https://www.sanguosha.cn/pc/hero-detail-318.html)、[张任 #324](https://www.sanguosha.cn/pc/hero-detail-324.html) |

另有 [吴国太](https://www.sanguosha.cn/pc/news-detail-2424.html)、[卞夫人](https://www.sanguosha.cn/pc/news-detail-2446.html)、[公孙瓒](https://www.sanguosha.cn/pc/news-detail-2368.html)、[曹洪](https://www.sanguosha.cn/pc/news-detail-2368.html) 依公告单独登记。它们使用独立编号，不借用同名身份将编号。国战技能调整以[标准场公告](https://www.sanguosha.cn/pc/news-detail-2152.html)、[2026 年 7 月公告](https://www.sanguosha.cn/pc/news-detail-2342.html)、[2026 年 8 月公告](https://www.sanguosha.cn/pc/news-detail-2368.html)和[2026 年 12 月公告](https://www.sanguosha.cn/pc/news-detail-2446.html)等为据。具体改动按将列在[国战变更表](mobile-kingdom-notices.json)。

其中六张国战将牌可对照[何太后和界小乔](https://www.sanguosha.cn/pc/guide-info-145.html)、[界周泰和界周瑜](https://www.sanguosha.cn/pc/guide-info-93.html)、[界刘备](https://www.sanguosha.cn/pc/guide-info-21.html)、[李典](https://www.sanguosha.cn/pc/guide-info-84.html)及[界小乔的阴阳鱼数](https://www.sanguosha.cn/pc/guide-info-91.html)。体力和技能来源在国战变更表中分列。

### 单挑擂台

[何进 #299](https://www.sanguosha.cn/pc/hero-detail-299.html)、[牛金 #300](https://www.sanguosha.cn/pc/hero-detail-300.html)、[韩遂 #301](https://www.sanguosha.cn/pc/hero-detail-301.html) 只进移动版单挑池。图鉴把三张资料放在身份栏，实际玩法涉及单一对手、替补和登场顺序。见[单挑选将上篇](https://www.sanguosha.cn/pc/guide-info-37.html)、[下篇](https://www.sanguosha.cn/pc/guide-info-38.html)与[韩遂攻略](https://www.sanguosha.cn/pc/guide-info-50.html)。

## 交互与版本差异

以下说明哪些规则取自官方资料，哪些是墨阵为浏览器操作、模型决策和断点恢复采用的处理方式。

| 武将 | 在墨阵里怎样操作或核对 |
| --- | --- |
| [祢衡 #304](https://www.sanguosha.cn/pc/hero-detail-304.html) | 发动「狂才」后，主动出牌与响应各有五秒。每用一张牌，主动时间减一秒，响应时间保持五秒。摸满五张后结束出牌。 |
| [刘晔 #306](https://www.sanguosha.cn/pc/hero-detail-306.html) | 霹雳车的牌面参数见[攻略 107](https://www.sanguosha.cn/pc/guide-info-107.html)，效果采用[公告 1051](https://www.sanguosha.cn/pc/news-detail-1051.html)的修改，离开装备区后不再自动销毁。 |
| [庞德公 #312](https://www.sanguosha.cn/pc/hero-detail-312.html) | 选宝物后按任意顺序点去三处灰尘。这是墨阵对擦拭操作的适配。提前停止会消耗本阶段的机会，宝物不生效。 |
| [郑玄 #374](https://www.sanguosha.cn/pc/hero-detail-374.html) | 「整经」采用墨阵的逐张翻阅玩法。可提前收卷，最多保留四种牌名，重名即停并把重复牌放回牌堆顶。选至少一张交给一人作「经」，余牌自己拿。持经者下次准备时收牌，跳过判定和摸牌。 |
| [司马师 #387](https://www.sanguosha.cn/pc/hero-detail-387.html) | 调换座次只改变行动与距离顺序，各席仍保有自己的牌和身份。由「擅立」授予的专属表情采用墨阵自定的玉玺。 |
| [张仲景等](https://www.sanguosha.cn/pc/guide-info-162.html) | 「仁」区是全桌共用的独立牌区，最多六张。核对牌区守恒时，区内的实体牌单独计数。 |
| [蒋琬改 #429](https://www.sanguosha.cn/pc/hero-detail-429.html) | 图鉴列了两次「镇庭」。因「尽瘁」能移除其中的背水选项，墨阵把这两条作为同一技能的前后两态。此编号共计两项技能。 |
| [谋徐晃 #441](https://www.sanguosha.cn/pc/hero-detail-441.html) | 「断粮」属于主动技。双方各暗选一次，墨阵约定猜中即拦截，猜错则执行。选「围城断粮」不限距离，目标已有兵粮时改为取牌。选「擂鼓进军」则按决斗结算。标准和界徐晃保留转化技。 |
| [谋杨婉 #452](https://www.sanguosha.cn/pc/hero-detail-452.html) | 「暝眩」按图鉴概要适配为选择手牌，由引擎随机分给不同的其他角色。收牌者随后出杀，或交回一张牌并让发动者摸牌。 |
| [张奋 #593](https://www.sanguosha.cn/pc/hero-detail-593.html) | 「渠冲」可造进击或守御大攻车，耐久分别为二和三。官方图鉴列明攻击范围和耐久，未能确认固定花色点数。墨阵将其视为无花色、无点数的衍生装备。 |
| [SP曹操 #632](https://www.sanguosha.cn/pc/hero-detail-632.html) | 本将牌同时列出「令法」与「治暗」。通过「令法」再次得到「治暗」时，墨阵保留原有的有效技能，避免重复结算。「奸雄」沿用已有实现。 |
| [势孙綝 #660](https://www.sanguosha.cn/pc/hero-detail-660.html)与[界严颜 #667](https://www.sanguosha.cn/pc/hero-detail-667.html) | 墨阵参考[势魏延](https://www.sanguosha.cn/pc/hero-detail-615.html)和[公告 2152](https://www.sanguosha.cn/pc/news-detail-2152.html)，两项条件同时达成才触发「乘势」。「戮连」要求目标中有人体力不高于自己，有人装备数不多于自己。「拒战」要求在当前状态的第三次指定时，自己还符合该状态的使用者或目标条件。 |
| [魔曹植 #698](https://www.sanguosha.cn/pc/hero-detail-698.html) | 见[上线公告](https://www.sanguosha.cn/pc/news-detail-2448.html)。墨阵使用原创文字牌。选定魔将后，从魏、蜀、吴、群中选择本局势力。「黍离」产生的愁醴仅保留弃牌花色，没有点数，也不占手牌上限。当酒使用后回手，使用同花色锦囊后才能再用。不会改变普通酒或常规牌堆，也不会把身份技能引入国战。 |

**大攻车与废除装备栏**　墨阵将 [张奋的大攻车](../../game/expansions/frontier/north/siege.ts) 视为无花色、无点数的独立衍生装备，不能按黑牌或零点牌支付费用。可以选它作为拆除、顺手、征荣或破军的目标。非「渠冲」使其离开装备区时，防止本次移动并扣一点耐久。耐久归零即销毁，不移入原定区域。因缺少官方废栏判例，墨阵在废除武器栏时也采用此规则。耐久尚余则车仍在，已废栏不能装新武器。摧阵废栏与守御抵挡伤害分别扣耐久。[对应测试](../../tests/frontier-north-siege.test.ts)

另可核对[神太史慈的神著](https://www.sanguosha.cn/pc/news-detail-1213.html)、[周处的彰名](https://www.sanguosha.cn/pc/news-detail-1158.html)、[谋吕蒙的夺荆](https://www.sanguosha.cn/pc/news-detail-2051.html)及[张昌蒲的抵诽和严教](https://www.sanguosha.cn/pc/guide-info-157.html)。国战以本模式的公告和攻略为准。例如，[马谡的制蛮](https://www.sanguosha.cn/pc/guide-info-11.html)和[荀攸的奇策](https://www.sanguosha.cn/pc/guide-info-133.html)涉及变更副将，不套用身份技能。

## 未开放的条目

[官方总表](https://www.sanguosha.cn/pc/hero-list.html)列有 593 个独立编号。[离线资料](mobile-official-facts.json)收录 591 个身份栏，其中 116 个另有国战栏，2 个编号缺完整详情。分模式合计 709 条记录。独立公告和墨阵原创均不占这 709 条。

| 图鉴记录 | 总数 | 已接入 | 未接入 | 说明 |
| --- | ---: | ---: | ---: | --- |
| 身份 | 588 | 547 | 41 | 34 个版本缺规则或有冲突，7 项只适合国战 |
| 国战 | 116 | 69 | 47 | 不含仅由公告登记的 4 张将牌 |
| 单挑专属 | 3 | 3 | 0 | 从图鉴的 591 个身份栏中独立列出 |
| 缺完整详情 | 2 | 0 | 2 | 玩法尚未核实 |
| 合计 | 709 | 619 | 90 | 同一编号在多个玩法分别计数 |

### 尚未在任何玩法开放的 37 个编号

目前 547 个编号可进身份池，另有 6 个编号仅在国战开放、3 个编号仅在单挑开放，合计 556 个。下方 37 个编号均未在任何玩法开放。其中一些人物还有其他已开放的编号，查找时请一起核对姓名和编号。

| 未开放的原因 | 涉及的图鉴编号 |
| --- | --- |
| 仅标明国战专属，缺具体技能规则 | 李傕郭汜 #326 |
| 身份版本需要补证 | 王凌 #333、神荀彧 #337、神孙策 #338、孙邵 #397、荀谌 #398、南华老仙 #399、费祎 #400、杜预 #402、糜夫人 #405、马元义 #427、孙寒华 #439、桥公 #447、皇甫嵩 #449、吕范 #450、朱儁 #451、谋·马超 #453、谋·张飞 #454、谋·赵云 #455、马日磾 #494、谋·曹操 #498、谋·曹仁 #499 |
| 身份版本需要补证 | 曹嵩 #502、十常侍 #554、曹髦 #584、司马昭 #599 |
| 身份版本需要补证 | 势·董昭 #602、友·诸葛亮 #604、友·徐庶 #606、崔芙 #637、骥·李典 #648、阳球 #651、谋·朱然 #652、界郭皇后 #693、丁姝 #699 |
| 缺完整详情 | 朱绩 #653、马腾 #659 |

[身份逐项原因](#身份版本逐项说明) · [国战逐项原因](#国战版本的缺口) · [缺失详情](#尚缺完整详情)

### 模式有限制

[孔融 #316](https://www.sanguosha.cn/pc/hero-detail-316.html)、[邹氏 #319](https://www.sanguosha.cn/pc/hero-detail-319.html)、[糜夫人 #322](https://www.sanguosha.cn/pc/hero-detail-322.html)、[张任 #324](https://www.sanguosha.cn/pc/hero-detail-324.html)、[蒋钦 #325](https://www.sanguosha.cn/pc/hero-detail-325.html)、[李傕郭汜 #326](https://www.sanguosha.cn/pc/hero-detail-326.html)、[吕范 #327](https://www.sanguosha.cn/pc/hero-detail-327.html) 的身份栏依赖暗将、副将、阵法等国战条件，或有国战专属说明，不加入普通身份池。除 #326 仍缺技能规则，其余 6 个编号都已进入国战。具体限制如下。

| 图鉴编号 | 无法在单将身份场执行的规则 |
| --- | --- |
| #316 孔融、#319 邹氏 | 前者检查伤害来源有无暗将，后者涉及将牌的明置与暗置。 |
| #322 糜夫人 | 技能涉及明置或移除将牌，与身份 #405 分开核对。 |
| #324 张任、#325 蒋钦 | 前者检查副将及围攻，后者涉及暗将和围攻。身份版蒋钦另有 #430。 |
| #326 李傕郭汜 | 图鉴只标明国战专属。 |
| #327 吕范 | 「典财」涉及变更副将，与身份 #450 的规则不同。 |

### 尚缺完整详情

[朱绩 #653](https://www.sanguosha.cn/api/generals/653)及[马腾 #659](https://www.sanguosha.cn/api/generals/659)的详情接口在本次核对时返回 HTTP 500。局部网页文字不足以补齐全部字段，暂不据此生成将牌。

### 身份版本逐项说明

| 编号与官网入口 | 仍需核对的内容 |
| --- | --- |
| [王凌 #333](https://www.sanguosha.cn/pc/hero-detail-333.html) | 「秘备」完成后会获得「谋立」，尚缺该技能的发动条件与效果。 |
| [神荀彧 #337](https://www.sanguosha.cn/pc/hero-detail-337.html)、[孙邵 #397](https://www.sanguosha.cn/pc/hero-detail-397.html)、[荀谌 #398](https://www.sanguosha.cn/pc/hero-detail-398.html)、[费祎 #400](https://www.sanguosha.cn/pc/hero-detail-400.html) | 缺移动版「智囊」的完整牌名范围。神荀彧还要核实奇正相生，荀谌要核实兵临城下，费祎要核实调剂盐梅的实体牌与结算。 |
| [神孙策 #338](https://www.sanguosha.cn/pc/hero-detail-338.html) | 图鉴中的 6 无法单独说明开局体力和上限是否相同。[公告 1178](https://www.sanguosha.cn/pc/news-detail-1178.html)及[公告 2051](https://www.sanguosha.cn/pc/news-detail-2051.html)尚未解决这一点。 |
| [南华老仙 #399](https://www.sanguosha.cn/pc/hero-detail-399.html) | 需核实「御风」计分和「天书」衍生的太平要术在身份场的牌面与效果。 |
| [杜预 #402](https://www.sanguosha.cn/pc/hero-detail-402.html) | 缺身份场「三陈」觉醒后的「灭吴」说明。[国战公告](https://www.sanguosha.cn/pc/news-detail-2446.html)记录了另一模式的重制，不能直接套用。 |
| [糜夫人 #405](https://www.sanguosha.cn/pc/hero-detail-405.html)、[马元义 #427](https://www.sanguosha.cn/pc/hero-detail-427.html) | 分别缺「清玉」后获得的「悬存」和「谋篡」后获得的「兵祸」的触发、目标及数量规则。 |
| [孙寒华 #439](https://www.sanguosha.cn/pc/hero-detail-439.html) | [用间篇公告 882](https://www.sanguosha.cn/pc/news-detail-882.html)已列出刺杀规则。剩余问题是「冲虚」兑换技能升级或摸牌时各需多少积分。 |
| [桥公 #447](https://www.sanguosha.cn/pc/hero-detail-447.html) | 需核实「遗珠」置入牌堆的位置与时机，以及「鸾俦」的共患关系何时解除。 |
| [皇甫嵩 #449](https://www.sanguosha.cn/pc/hero-detail-449.html)、[吕范 #450](https://www.sanguosha.cn/pc/hero-detail-450.html)、[朱儁 #451](https://www.sanguosha.cn/pc/hero-detail-451.html) | 三人均需要「整肃」可选项目、成败条件和奖励。另需核实「讨乱」「势击」「调度」的分支。 |
| [谋·马超 #453](https://www.sanguosha.cn/pc/hero-detail-453.html) | 需核实「铁骑」各谋弈分支的取牌与摸牌数量。 |
| [谋·张飞 #454](https://www.sanguosha.cn/pc/hero-detail-454.html)、[谋·赵云 #455](https://www.sanguosha.cn/pc/hero-detail-455.html) | 缺「协力」的任务和判定条件。另需核实张飞的增伤与惩罚数值。[张飞修复公告](https://www.sanguosha.cn/pc/news-detail-1423.html) · [赵云调整公告](https://www.sanguosha.cn/pc/news-detail-1505.html) |
| [马日磾 #494](https://www.sanguosha.cn/pc/hero-detail-494.html) | 需核实「六经」和具体牌名及类别的对应表。 |
| [谋·曹操 #498](https://www.sanguosha.cn/pc/hero-detail-498.html) | 需核实「治世」初始值、增减条件及对摸牌和花色的影响。 |
| [谋·曹仁 #499](https://www.sanguosha.cn/pc/hero-detail-499.html) | 需核实「据守」「解围」的发动时点、次数、弃牌上限与护甲数。 |
| [曹嵩 #502](https://www.sanguosha.cn/pc/hero-detail-502.html) | 「亿金」的六个标记分别缺牌名、效果和移除条件。[临时禁用公告](https://www.sanguosha.cn/pc/news-detail-1802.html)未提供这些牌面。 |
| [十常侍 #554](https://www.sanguosha.cn/pc/hero-detail-554.html) | [预热活动 FAQ](https://www.sanguosha.cn/pc/news-detail-1600.html)未列齐十张常侍牌的技能及结党时的互斥组合。还需核实休整后重选的流程。 |
| [曹髦 #584](https://www.sanguosha.cn/pc/hero-detail-584.html) | 已核实道心阈值，仍缺「决进」所赋「向死存魏」光环的完整效果，包括虚拟牌和救援规则。[描述调整](https://www.sanguosha.cn/pc/news-detail-1872.html)和[放逐异常公告](https://www.sanguosha.cn/pc/news-detail-2221.html)均未补全。 |
| [司马昭 #599](https://www.sanguosha.cn/pc/hero-detail-599.html) | 「挟征」涉及不同模式和等级。仍需核对兵临城下的独立牌文，以及「昭凶」获得的「荡异」的完整效果。 |
| [势·董昭 #602](https://www.sanguosha.cn/pc/hero-detail-602.html) | 需核实两张「瞒天过海」的牌面、结算流程和智囊范围。 |
| [友·诸葛亮 #604](https://www.sanguosha.cn/pc/hero-detail-604.html) | 需核实「卧龙演策」的初始预测数、输入顺序和「方遒」各项加成。 |
| [友·徐庶 #606](https://www.sanguosha.cn/pc/hero-detail-606.html) | 图鉴将玄剑的数值连写，无法确定牌面及距离参数。 |
| [崔芙 #637](https://www.sanguosha.cn/pc/hero-detail-637.html) | 图鉴重复列出三次「褽装」，需逐一确认各形态的初始体力、势力和切换条件。 |
| [骥·李典 #648](https://www.sanguosha.cn/pc/hero-detail-648.html) | 图鉴中「慨公」与「断津」同文，但「合御」还涉及「慨公」用牌，无法由现有资料还原完整效果。 |
| [阳球 #651](https://www.sanguosha.cn/pc/hero-detail-651.html) | 三项技能和玩法提示均与[星法正 #650](https://www.sanguosha.cn/pc/hero-detail-650.html)相同，和阳球的弃牌简介不符。仅按能互证的星法正记录接入。 |
| [谋·朱然 #652](https://www.sanguosha.cn/pc/hero-detail-652.html) | 「合援」重复上次「镇围」末项时，若末项为伤害，来源、目标和无合法目标时的处理仍待核实。 |
| [界郭皇后 #693](https://www.sanguosha.cn/pc/hero-detail-693.html)、[丁姝 #699](https://www.sanguosha.cn/pc/hero-detail-699.html) | 官方接口的性别字段与人物资料矛盾。性别影响选取目标，待核对另一份官方牌面。 |

### 国战版本的缺口

未进入移动版国战池的 47 个图鉴印次分为以下几类。请按[国战变更表](mobile-kingdom-notices.json)和[验收记录](mobile-coverage.json)里的 `kingdomEvidence` 与 `hpSource` 分别追溯技能和体力。身份体力不能直接除以二当成国战阴阳鱼数。

| 印次 | 处理依据 |
| --- | --- |
| [界夏侯惇 #166](https://www.sanguosha.cn/pc/hero-detail-166.html) | 仅适用旧国战。对照[攻略 84](https://www.sanguosha.cn/pc/guide-info-84.html)和[公告 2152](https://www.sanguosha.cn/pc/news-detail-2152.html)，旧版为两鱼，逐点判定。当前国战池开放[夏侯惇 #17](https://www.sanguosha.cn/pc/hero-detail-17.html)，两鱼半，每次伤害判定。 |
| [沙摩柯 #293](https://www.sanguosha.cn/pc/hero-detail-293.html) | 两个玩法分栏都列「蒺藜」，缺本国战版本的阴阳鱼数。 |
| [李傕郭汜 #326](https://www.sanguosha.cn/pc/hero-detail-326.html) | 两栏均标国战专属，尚缺「凶算」的具体发动条件和结算条款。 |

**仅列一项技能的 30 个印次**　官方国战栏只列一项共用技能。这些版本还需核实技能是否齐全或补充国战体力资料。马岱只列「马术」，戏志才只列「天妒」。

[SP庞德 #67](https://www.sanguosha.cn/pc/hero-detail-67.html)、[SP关羽 #68](https://www.sanguosha.cn/pc/hero-detail-68.html)、[SP貂蝉 #71](https://www.sanguosha.cn/pc/hero-detail-71.html)、[马岱 #138](https://www.sanguosha.cn/pc/hero-detail-138.html)、[界·张角 #149](https://www.sanguosha.cn/pc/hero-detail-149.html)、[界·马超 #156](https://www.sanguosha.cn/pc/hero-detail-156.html)、[界·甘宁 #158](https://www.sanguosha.cn/pc/hero-detail-158.html)、[界·大乔 #162](https://www.sanguosha.cn/pc/hero-detail-162.html)。

[界·郭嘉 #169](https://www.sanguosha.cn/pc/hero-detail-169.html)、[界·华佗 #171](https://www.sanguosha.cn/pc/hero-detail-171.html)、[界·吕布 #172](https://www.sanguosha.cn/pc/hero-detail-172.html)、[戏志才 #215](https://www.sanguosha.cn/pc/hero-detail-215.html)、[界·孙尚香 #236](https://www.sanguosha.cn/pc/hero-detail-236.html)、[界·貂蝉 #238](https://www.sanguosha.cn/pc/hero-detail-238.html)、[马云騄 #247](https://www.sanguosha.cn/pc/hero-detail-247.html)、[界·卧龙诸葛 #262](https://www.sanguosha.cn/pc/hero-detail-262.html)。

[界·荀彧 #264](https://www.sanguosha.cn/pc/hero-detail-264.html)、[界·孟获 #276](https://www.sanguosha.cn/pc/hero-detail-276.html)、[界·祝融 #277](https://www.sanguosha.cn/pc/hero-detail-277.html)、[界·孙坚 #283](https://www.sanguosha.cn/pc/hero-detail-283.html)、[界·蔡文姬 #292](https://www.sanguosha.cn/pc/hero-detail-292.html)、[界·孙策 #295](https://www.sanguosha.cn/pc/hero-detail-295.html)、[界·张昭张纮 #296](https://www.sanguosha.cn/pc/hero-detail-296.html)、[界·刘禅 #297](https://www.sanguosha.cn/pc/hero-detail-297.html)。

[傅佥 #472](https://www.sanguosha.cn/pc/hero-detail-472.html)、[阮慧 #473](https://www.sanguosha.cn/pc/hero-detail-473.html)、[马日磾 #494](https://www.sanguosha.cn/pc/hero-detail-494.html)、[王濬 #495](https://www.sanguosha.cn/pc/hero-detail-495.html)、[界·吴懿 #503](https://www.sanguosha.cn/pc/hero-detail-503.html)、[界·朱治 #505](https://www.sanguosha.cn/pc/hero-detail-505.html)。

**列出多项技能的 14 个印次**　还需核实同一版本的国战准入依据与双将体力。

[界·甄姬 #237](https://www.sanguosha.cn/pc/hero-detail-237.html)、[界·伊籍 #257](https://www.sanguosha.cn/pc/hero-detail-257.html)、[界·庞德 #267](https://www.sanguosha.cn/pc/hero-detail-267.html)、[谋·曹操 #498](https://www.sanguosha.cn/pc/hero-detail-498.html)、[谋·曹仁 #499](https://www.sanguosha.cn/pc/hero-detail-499.html)、[谋·周瑜 #500](https://www.sanguosha.cn/pc/hero-detail-500.html)、[谋·甄姬 #501](https://www.sanguosha.cn/pc/hero-detail-501.html)。

[曹嵩 #502](https://www.sanguosha.cn/pc/hero-detail-502.html)、[裴秀 #504](https://www.sanguosha.cn/pc/hero-detail-504.html)、[杨阜 #555](https://www.sanguosha.cn/pc/hero-detail-555.html)、[谋·大乔 #556](https://www.sanguosha.cn/pc/hero-detail-556.html)、[郭女王 #562](https://www.sanguosha.cn/pc/hero-detail-562.html)、[星·魏延 #563](https://www.sanguosha.cn/pc/hero-detail-563.html)、[界·朱桓 #564](https://www.sanguosha.cn/pc/hero-detail-564.html)。

此外，[陆逊](https://www.sanguosha.cn/pc/news-detail-2152.html)和[法正](https://www.sanguosha.cn/pc/news-detail-2446.html)另有国战公告，尚未将完整技能与体力核对到同一印次。这两项公告候选单独保留，不计入上述 47 个图鉴印次。

## 怎样核查一名武将

**查当前将池时，以[逐将验收表](mobile-coverage.md)和本轮验收为准。** [早期名册对照](mobile-roster-status.md)只用于追溯候选来源。它按较早的印次集合查找，因此「无候选」可能包括已接入的新将。[旧审计脚本](../../scripts/audit-mobile-roster.ts)和[现行报表](../../scripts/mobile-coverage.ts)读取的将池不同。

### 查看本轮验收明细

[下载 2026 年 12 月 24 日逐将逐技能明细（CSV）](mobile-rollout-24.csv)。用 UTF-8 打开，首行为列名，另有 1,374 行记录。每行对应一个玩法版本下的一项技能，资料不全的印次保留占位行。

- **只看新将**　筛选「本次状态」为「本次新增」，再选「玩法」。718 行对应 358 个新增印次。按「版本标识」去重统计武将数，按「版本标识」和「技能」一起核对技能。
- **看某个印次**　按「来源编号」和「玩法」联合查找。四张国战公告牌用 `notice-` 开头的编号。单挑三将保留身份栏编号，筛选「单挑专属」即可定位。
- **查测试范围**　「规则定向断言」记录技能规则验证。「Go 整局及回放次数（按将）」和「本地模拟局数（按将）」按将统计，同一印次各行重复显示，不能跨技能累加。要查可归属的公开事件，请看「技能公开事件次数」。零次可能表示被动效果没有独立公开事件。空白表示该列没有对应证据。
- **查模型样本**　「本次模型信息检查」表示核对了哪些视角能看到技能说明。只看真实模型选择时，筛选「本次 Flash 选择抽样」非空的行。

例如，按「身份／军八」和编号 61 查刘协的「密诏」。本地模拟有 84 局，真实 Go 房间有 2 局，模拟里记录到 248 次公开技能事件。前两列按将统计局数，后一列才按技能统计事件。

### 本地验收结果

本次规则引擎指纹为 `a50e20d1736d3343d64b9575578331e11acf32dd01b9bb28908f4bb007da0731`。下表记录该候选版本的本地测试结果。

| 检查项目 | 实测结果 |
| --- | --- |
| 全量测试 | 最终 `npm test` 通过 1,662 / 1,662，无跳过。 |
| [规则定向检查](mobile-checks.json) | 图鉴与公告已开放的 1,200 项技能全部通过。新增 718 项，分为身份 651 项、国战 61 项、单挑 6 项。已有 482 项。4 名墨阵原创将的 8 项技能单独列出，其余 166 行属于未开放记录。 |
| [本地整局模拟](mobile-simulation.json) | 移动版、经典版各 10,000 局，共 20,000 局，失败 0 局。移动版身份将最少上场 54 局，国战将最少上场 463 局。 |
| [移动版单挑模拟](mobile-duel-simulation.json) | 另跑 110 局，使用墨阵 V16。何进、牛金、韩遂分别上场 30、51、24 局。 |
| [独立选将与重连](mobile-drafts.json) | 另测 163 间房。身份、军八各 69 间，均覆盖 551 将。国战 25 间，73 将都在主将、副将位置验证。 |
| 真实 Go 房间整局 | 身份 46 局、军八 41 局、国战 29 局、单挑 32 局，共 148 局。共提交 24,942 次动作，核对 52,590 次房间状态响应，验证 765 次重连。每局均检查重复提交被拒、私有信息隔离和回放一致性。 |

其中，321 张新增身份将牌均在身份和军八各上场至少一次。34 张新增国战将牌各自担任过主将和副将。单挑按真正登场计，何进 13 局、牛金 10 局、韩遂 13 局。单局可以轮换多名武将。逐将上场检查与针对某项技能专门构造的联机测试分开统计，后者见[逐将验收表](mobile-coverage.md)的「房间定向通过」列。

**为何汇总表和 CSV 相差七项技能？**　[逐将验收表](mobile-coverage.md)开头只汇总有官方图鉴编号的技能，共 1,193 项。公孙瓒、曹洪、吴国太、卞夫人四张国战公告牌的 7 项技能在[国战版本依据](mobile-coverage.md#国战版本依据)中另列。CSV 将两部分合计为 1,200 项。

### 模型抽检与历史数据

[补充验收记录](mobile-rollout-24-acceptance.json)中的 `flash` 和 `flashBatches` 汇总了本轮 12 次真实调用。返回的模型名均为 `deepseek-flash`，累计输入 11,652 token，输出 16,863 token。

- **匿名规则问答**　97 / 97 题答对。补充的 40 题覆盖本次新增的 34 个国战印次，以及 3 名新增单挑将的 6 项技能。
- **合法选项抽检**　为 77 个不同的新增身份版本各选取一个局面，给出引擎的合法选项。77 / 77 次选择符合指定目标且在引擎执行成功。CSV 的「本次 Flash 选择抽样」只标记这些选择。

这些样本验证局部判断，未让 Flash 打完整局或遍测所有技能。本轮沿用已有自研 AI 权重，未重新训练。

[逐将验收表](mobile-coverage.md)的 Flash 列来自[历史抽样](mobile-samples.json)。按技能去重后，历史数据为 93 项通过、1 项未通过。未通过的是身份 SP 公孙瓒 #64 的「义从」。本次第 3 批首题改写了同一边界条件。体力恰为二时，他人到你的基础距离为二，模型答对了修正后的距离三。这道复测题已计入 97 题，历史结果保留。

### 正式服七种玩法实测

[墨阵正式服](https://mozhensha.duckdns.org/)于 2026 年 12 月 24 日 06:19 UTC 部署 Docker 版本 `mobilego24`。七种玩法各用一个全席墨阵 V16 临时房完成一局。共记录 **1,873 个规则动作、1,684 次 V16 决策**，有 19 个不同的新增印次实际登场。六种玩法使用移动版，欢乐成双沿用经典版。临时房已关闭。

每局均读取公开回放和完整回放的分页接口，并另用完整规则日志独立重演。七局的状态与胜方均通过核验。[补充验收记录](mobile-rollout-24-acceptance.json)的 `v16Server` 逐局列出人数、轮数、决策数与新增印次。`publicFirstPageFrames` 和 `fullFirstPageFrames` 只统计各自首页的帧数。

另有三次探测已关闭，未计入上述七局。首次军八的测试脚本读错回放返回结构。一次欢乐成双仍在第 64 轮推进时，脚本达到 1,600 步上限。另一次欢乐成双已结束，本地重演却使用了 138 将的默认配置。后来用同一份新完成的欢乐成双日志（12 轮、348 个规则动作）做对照，138 将配置失败，匹配正式服的 139 将配置通过。[离线重演与将池开关](../backend/06-security-anticheat.md#离线重演与将池开关)

**欢乐成双本地对照**　同样的 128 个种子各跑 138 将和 139 将两种配置。共 256 局均自然结束并通过重演。其中 139 将配置下的种子 851018 在第 120 轮以和局结束。这组对照及线上实测单独统计，不并入 20,000 局本地模拟。

### 复现同一印次

1. 在[逐将验收表](mobile-coverage.md)按模式和编号定位，确认能否选到该印次。普通身份和国战分别使用 `mobile:identity:<编号>` 与 `mobile:kingdoms:<编号>`。单挑三将保留原图鉴编号，在 [JSON 明细](mobile-coverage.json) 中查 `effectiveMode=duel1v1`。公告独立印次按 `notice-` 开头的键查找，墨阵原创使用 `ink:identity:` 前缀。
2. 查[官方事实表](mobile-official-facts.json)和[国战变更表](mobile-kingdom-notices.json)，再对照[身份技能实现](../../game/expansions/frontier/)或[国战规则](../../game/kingdoms.ts)。技能名一致只能证明名册对应。效果、触发顺序及可见范围要单独核实。
3. 查看[逐技能定向记录](mobile-checks.json)、[选将记录](mobile-drafts.json)、[整局回归](mobile-simulation.json)和[单挑回归](mobile-duel-simulation.json)，按需核对引擎断言和上场记录。
4. 身份和国战用 `node --import tsx scripts/simulate-mobile.ts --case <样局编号>` 复现。单挑用 `node --import tsx scripts/simulate-mobile-duel.ts --seed <样局编号> --games 1`。复现前核对引擎指纹，旧指纹下的统计只说明当时的实现。

[返回扩展规则索引](README.md) · [建房与对局](../playing.md) · [最初五批 50 将记录](mobile-50.md)
