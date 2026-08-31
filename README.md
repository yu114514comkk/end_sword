# 结束之剑 End Sword

Minecraft 基岩版行为包（Script API，稳定版 `@minecraft/server`）。

把一把**木剑**在铁砧上命名为「**结束之剑**」即可获得以下能力：

- 攻击任何实体 → 直接删除（玩家会被 kill）
- 死亡不掉落（自动附加 `keepOnDeath`）
- 被 `/clear @a` 清除后自动补回
- 剑的主人（拿过剑的玩家）：
  - 受到任何伤害瞬间回满血，并持续获得抗性 255 / 防火
  - 被 `/kill` 等强制死亡后，重生瞬间自动传回死亡地点、回满血、剑自动补回

## 安装

1. 从 [Releases](../../releases) 下载 `.mcpack`，或把本仓库打包为 zip 后改后缀为 `.mcpack`
2. 双击导入 Minecraft
3. 在世界设置中启用该行为包

建议开启 `/gamerule doimmediaterespawn true`，让 `/kill` 后的复活几乎无感。

## 兼容性

`min_engine_version` 为 1.21.0，适用于 1.21+（含 1.26.10）。
