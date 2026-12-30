# 五款竖屏图文聚会游戏选型

建议先做 **《心照图鉴》**。一张图可以同时让人想到“归途”和“离开”，程序只需比较各自勾选的集合就能裁决。它对图文联想的依赖很强，单手点按即可玩完，且无需识别自由手绘或理解任意短句。

| 编号 | 原作 | 改编名与设计 | 类型 | 为什么选 | 图文结合程度 |
|---|---|---|---|---|---|
| 1 | [Stella: Dixit Universe](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-1/blob/main/docs/research.md) | [心照图鉴](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-1/blob/main/docs/design.md) | 一词多图 · 预测共识 | 同一个词可以有多个好答案，机器无需裁判玩家的想象力 | 极强，读词选图再逐图揭晓 |
| 2 | [Dixit](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-2/blob/main/docs/research.md) | [梦境投稿箱](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-2/blob/main/docs/design.md) | 图配短句 · 混淆投票 | 出题和混入诱饵都有决策，适合轮换角色 | 极强，图转句再由句找图 |
| 3 | [Concept](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-3/blob/main/docs/research.md) | [图标翻译社](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-3/blob/main/docs/design.md) | 图标组句 · 合作猜词 | 图标天然可计算，玩家能主动纠正 AI 的误读 | 很强，中文词与图标双向转换 |
| 4 | [Pictomania](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-4/blob/main/docs/research.md) | [抢画快猜](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-4/blob/main/docs/design.md) | 同步造图 · 抢答 | 把画与猜压进同一段时间，保留抢先和补细节的取舍 | 很强，读词拼画、看半成品猜词 |
| 5 | [Pictures](research.md) | [九格造景局](design.md) | 材料重构 · 场景辨认 | 材料轮换带来五种解法，几何特征能支持本地判读 | 中高，以图猜图，改编增加中文场景名 |

## 怎么使用

每行原作链接指向研究，改编名指向设计。选定一款后，把对应提示词全文发给能访问本仓库的 Claude Code。五份是独立开发任务，本次只交付文档。进度文件在实际开发第一轮创建。

1. 《心照图鉴》　[原作调研](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-1/blob/main/docs/research.md) · [玩法设计](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-1/blob/main/docs/design.md) · [复制开发提示词](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-1/blob/main/docs/claude-prompt.md)
2. 《梦境投稿箱》　[原作调研](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-2/blob/main/docs/research.md) · [玩法设计](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-2/blob/main/docs/design.md) · [复制开发提示词](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-2/blob/main/docs/claude-prompt.md)
3. 《图标翻译社》　[原作调研](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-3/blob/main/docs/research.md) · [玩法设计](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-3/blob/main/docs/design.md) · [复制开发提示词](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-3/blob/main/docs/claude-prompt.md)
4. 《抢画快猜》　[原作调研](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-4/blob/main/docs/research.md) · [玩法设计](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-4/blob/main/docs/design.md) · [复制开发提示词](https://github.com/ssttmkkw-hue/claude-zhuoyou-1230-4/blob/main/docs/claude-prompt.md)
5. 《九格造景局》　[原作调研](research.md) · [玩法设计](design.md) · [复制开发提示词](claude-prompt.md)

## 筛选依据

先看图与中文之间是否需要反复转换，再看单人能否保留多人信息差、竖屏能否装下关键线索、离线判断是否能够解释。排序属于产品判断，尚未做真人试玩。

前两款共享看图联想，但第一款预测同伴会选哪些图，第二款要在诱饵中找出唯一作者。第三款用结构化图标降低识别成本。第四款的同步压力更强，对触控和识别要求也更高。第五款图像创作丰富，文字参与相对少。自由传画需要识别任意涂鸦，密集大图阵又会压缩竖屏细节，因此优先采用可计算的图元、特征和封闭候选集。五款均使用本地规则型 AI，能解释选择，无法理解任意画作或私人典故。

## 调研来源

采用可追溯的奖项、提名、推荐名单或署名实玩评测作为口碑依据，不引用浮动的 BGG 分数。规则整理为辅助资料，具体版次与计分见各研究页。以下链接仅供开发前阅读，游戏运行时不访问。

- **Stella: Dixit Universe**　[出版方英文规则书，第 3–7 页](https://cdn.svc.asmodee.net/production-libelludv2/uploads/2026/08/STELLA_RULES_EN_LD.pdf) · [Meeple Mountain 实玩评测](https://www.meeplemountain.com/reviews/stella-dixit-universe/)
- **Dixit**　[德国年度游戏奖评委会条目](https://www.spiel-des-jahres.de/en/games/dixit/) · [规则整理（英文）](https://www.ultraboardgames.com/dixit/game-rules.php)
- **Concept**　[德国年度游戏奖评委会条目](https://www.spiel-des-jahres.de/en/games/concept/) · [规则整理（英文）](https://www.ultraboardgames.com/concept/game-rules.php)
- **Pictomania**　[德国年度游戏奖评委会条目](https://www.spiel-des-jahres.de/en/games/pictomania/) · [规则整理（英文）](https://www.ultraboardgames.com/pictomania/game-rules.php)
- **Pictures**　[德国年度游戏奖评委会条目](https://www.spiel-des-jahres.de/en/games/pictures/) · [规则整理（英文）](https://www.ultraboardgames.com/pictures/game-rules.php)
