import { world, system, ItemStack, EquipmentSlot, EntityComponentTypes, GameMode, EnchantmentTypes } from "@minecraft/server";

const SWORD_NAME = "结束之剑";
const SWORD_TYPE = "minecraft:wooden_sword";
const OWNER_TAG = "end_sword_owner";
const SAVED_MODE_KEY = "end_sword_saved_mode";  // 存储原始模式

// 免死亡界面：立即重生（保留）
world.afterEvents.worldInitialize?.subscribe?.(() => {
    try { world.gameRules.doImmediateRespawn = true; } catch {}
});
system.run(() => {
    try { world.gameRules.doImmediateRespawn = true; } catch {}
});

function isEndSword(item) {
    return item !== undefined && item.typeId === SWORD_TYPE && item.nameTag === SWORD_NAME;
}

function makeEndSword() {
    const sword = new ItemStack(SWORD_TYPE, 1);
    sword.nameTag = SWORD_NAME;
    sword.keepOnDeath = true;
    try {
        const enchant = sword.getComponent("enchantable");
        if (enchant) enchant.addEnchantment(EnchantmentTypes.Unbreaking, 1);
    } catch {}
    return sword;
}

function getHeldItem(player) {
    const equip = player.getComponent(EntityComponentTypes.Equippable);
    return equip ? equip.getEquipment(EquipmentSlot.Mainhand) : undefined;
}

function hasEndSword(player) {
    const inv = player.getComponent(EntityComponentTypes.Inventory);
    if (!inv || !inv.container) return false;
    for (let i = 0; i < inv.container.size; i++) {
        if (isEndSword(inv.container.getItem(i))) return true;
    }
    return false;
}

// 攻击删除实体
world.afterEvents.entityHitEntity.subscribe((ev) => {
    const attacker = ev.damagingEntity;
    const target = ev.hitEntity;
    if (attacker.typeId !== "minecraft:player") return;
    if (!isEndSword(getHeldItem(attacker))) return;
    attacker.addTag(OWNER_TAG);
    if (target.typeId === "minecraft:player") {
        target.kill();
    } else {
        try { target.remove(); } catch { target.kill(); }
    }
});

// 受伤回满（保险）
world.afterEvents.entityHurt.subscribe((ev) => {
    const entity = ev.hurtEntity;
    if (entity.typeId !== "minecraft:player" || !entity.hasTag(OWNER_TAG)) return;
    const health = entity.getComponent(EntityComponentTypes.Health);
    if (health) health.resetToMaxValue();
});

// 每 10 tick 主循环
system.runInterval(() => {
    for (const player of world.getPlayers()) {
        const hasSword = hasEndSword(player);

        if (hasSword) {
            // 如果玩家有剑但还没有主人标签，说明是第一次获得，记录当前模式
            if (!player.hasTag(OWNER_TAG)) {
                const currentMode = player.getGameMode(); // 返回 GameMode 枚举值（数字）
                player.setDynamicProperty(SAVED_MODE_KEY, currentMode);
                player.addTag(OWNER_TAG);
            }

            // 强制设为创造模式（覆盖任何手动修改）
            try { player.setGameMode(GameMode.creative); } catch (e) {}

            // 保证剑的 keepOnDeath
            const inv = player.getComponent(EntityComponentTypes.Inventory);
            if (inv && inv.container) {
                for (let i = 0; i < inv.container.size; i++) {
                    const item = inv.container.getItem(i);
                    if (isEndSword(item) && !item.keepOnDeath) {
                        item.keepOnDeath = true;
                        inv.container.setItem(i, item);
                    }
                }
            }

            // 抗性与防火（极长持续时间，每10 tick刷新）
            player.addEffect("resistance", 999999, { amplifier: 255, showParticles: false });
            player.addEffect("fire_resistance", 999999, { amplifier: 0, showParticles: false });

        } else {
            // 没有剑：如果仍有主人标签，则恢复原来模式并清理
            if (player.hasTag(OWNER_TAG)) {
                const savedMode = player.getDynamicProperty(SAVED_MODE_KEY);
                if (savedMode !== undefined) {
                    try { player.setGameMode(savedMode); } catch (e) {}
                    player.removeDynamicProperty(SAVED_MODE_KEY);
                } else {
                    // 如果没有记录（异常情况），默认切回生存
                    try { player.setGameMode(GameMode.survival); } catch (e) {}
                }
                player.removeTag(OWNER_TAG);
            }
        }
    }
}, 10);
