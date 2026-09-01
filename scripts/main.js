import { world, system, ItemStack, EquipmentSlot, EntityComponentTypes, GameMode, EnchantmentTypes } from "@minecraft/server";

const SWORD_NAME = "结束之剑";
const SWORD_TYPE = "minecraft:wooden_sword";
const OWNER_TAG = "end_sword_owner";

// 免死亡界面：立即重生（对创造模式无影响，保留）
world.afterEvents.worldInitialize?.subscribe?.(() => {
    try {
        world.gameRules.doImmediateRespawn = true;
    } catch {}
});
system.run(() => {
    try {
        world.gameRules.doImmediateRespawn = true;
    } catch {}
});

function isEndSword(item) {
    return item !== undefined && item.typeId === SWORD_TYPE && item.nameTag === SWORD_NAME;
}

function makeEndSword() {
    const sword = new ItemStack(SWORD_TYPE, 1);
    sword.nameTag = SWORD_NAME;
    sword.keepOnDeath = true;
    // 添加附魔以显示光泽（耐久 I）
    try {
        const enchant = sword.getComponent("enchantable");
        if (enchant) {
            enchant.addEnchantment(EnchantmentTypes.Unbreaking, 1);
        }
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

// 攻击任何实体 -> 直接删除
world.afterEvents.entityHitEntity.subscribe((ev) => {
    const attacker = ev.damagingEntity;
    const target = ev.hitEntity;
    if (attacker.typeId !== "minecraft:player") return;
    if (!isEndSword(getHeldItem(attacker))) return;

    attacker.addTag(OWNER_TAG);
    if (target.typeId === "minecraft:player") {
        target.kill();
    } else {
        try {
            target.remove();
        } catch {
            target.kill();
        }
    }
});

// 受到任何伤害立刻回满血（保险，创造模式不触发）
world.afterEvents.entityHurt.subscribe((ev) => {
    const entity = ev.hurtEntity;
    if (entity.typeId !== "minecraft:player" || !entity.hasTag(OWNER_TAG)) return;
    const health = entity.getComponent(EntityComponentTypes.Health);
    if (health) health.resetToMaxValue();
});

// 每 10 tick：持有剑 -> 强制创造 + 保证 keepOnDeath；无剑 -> 取消主人状态并切回生存
system.runInterval(() => {
    for (const player of world.getPlayers()) {
        const hasSword = hasEndSword(player);
        if (!hasSword) {
            // 没有剑：移除主人标签，切回生存模式
            if (player.hasTag(OWNER_TAG)) {
                player.removeTag(OWNER_TAG);
                try {
                    player.setGameMode(GameMode.survival);
                } catch {}
            }
            continue;
        }

        // 有剑：确保标签，强制创造模式
        player.addTag(OWNER_TAG);
        try {
            player.setGameMode(GameMode.creative);
        } catch (e) {}

        // 保证剑的 keepOnDeath 属性（不补剑）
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

        // 额外保护（抗性/防火）
        player.addEffect("resistance", 60, { amplifier: 255, showParticles: false });
        player.addEffect("fire_resistance", 60, { amplifier: 0, showParticles: false });
    }
}, 10);
