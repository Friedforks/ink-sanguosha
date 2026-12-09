# 代码、素材与署名

Copyright © 2026 Friedforks and contributors. 项目原创代码及随代码提供的项目文档采用 **GNU Affero General Public License version 3 only**。SPDX 标识为 `AGPL-3.0-only`。许可全文见 [LICENSE](LICENSE)。

## 本仓库的发布范围

公开版提供运行牌桌所需的规则、联网、前端和模型适配代码。用于公开版的文字牌面、武将标识、界面矢量图及基础提示音的绘制与合成代码一并按上述许可提供。玩家可以导入自己有权使用的音频。

演示站使用的原画、牌画、武将图集、动态立绘、场景画、自制背景音乐、原录制音效及其制作素材由各自权利人保留权利。GitHub 发布包不分发这些文件，其复用、改编和商业使用需另行取得权利人的许可。

《三国杀》及相关商标、官方游戏文案、官方音乐与配音等由相应权利人享有权利。本项目为独立实现，**公开版不集成官方安装包读取、官方原声播放器或第三方版权曲集入口**，仅提供本项目原创配乐与用户自备音频。规则资料引用用于指示来源与实现互操作。使用第三方资源请遵守权利人的条款。[游卡用户许可](https://www.sanguosha.cn/index.php/pc/news-detail-445.html)

## 随源码提供的第三方文件

| 内容 | 来源与许可 |
| --- | --- |
| Sites Vite 插件 | OpenAI，MIT，见[原始声明](scripts/vite/sites-vite-plugin.LICENSE)。 |
| shadcn Tailwind 样式和 shadcn/ui 组件 | shadcn，MIT。保留的[许可原文](vendor/shadcn-tailwind-4.13.0.LICENSE.md)及[上游仓库](https://github.com/shadcn-ui/ui)。 |
| npm 依赖 | 实际版本及包来源见 [package-lock.json](package-lock.json)。分发构建产物时请保留所使用依赖要求的许可与署名。 |

如果你修改此程序后提供联网服务，请在界面显著位置让远程用户免费取得实际运行版本的对应源码，包含该版本所需的构建和安装脚本。固定到对应 Git 提交或版本归档，可避免源码链接与已上线版本漂移。[AGPL 第 13 条](https://spdx.org/licenses/AGPL-3.0-only.html)
