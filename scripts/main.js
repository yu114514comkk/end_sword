import { world, system, ItemStack, EquipmentSlot, EntityComponentTypes } from "@minecraft/server";

const SWORD_NAME = "结束之剑";
const SWORD_TYPE = "minecraft:wooden_sword";
const OWNER_TAG = "end_sword_owner";

const deathPoints = new Map();

// 免死亡界面：立即重生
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

// 世界里是否存在掉落的结束之剑（手动丢弃的情况）
function droppedEndSwordExists() {
    for (const dimId of ["overworld", "nether", "the_end"]) {
        try {
            const dim = world.getDimension(dimId);
            for (const itemEntity of dim.getEntities({ type: "minecraft:item" })) {
                const itemComp = itemEntity.getComponent("minecraft:item");
                if (itemComp && isEndSword(itemComp.itemStack)) return true;
            }
        } catch {}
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

// 受到任何伤害立刻回满血
world.afterEvents.entityHurt.subscribe((ev) => {
    const entity = ev.hurtEntity;
    if (entity.typeId !== "minecraft:player" || !entity.hasTag(OWNER_TAG)) return;
    const health = entity.getComponent(EntityComponentTypes.Health);
    if (health) health.resetToMaxValue();
});

// /kill 等强制死亡：记录死亡点，重生后立刻传回并回满状态
world.afterEvents.entityDie.subscribe((ev) => {
    const entity = ev.deadEntity;
    if (entity.typeId !== "minecraft:player" || !entity.hasTag(OWNER_TAG)) return;
    try {
        deathPoints.set(entity.id, {
            location: entity.location,
            dimension: entity.dimension,
        });
        // 把重生点设到死亡地点，避免跨区块/跨维度传送卡死
        entity.setSpawnPoint({
            x: Math.floor(entity.location.x),
            y: Math.ceil(entity.location.y),
            z: Math.floor(entity.location.z),
            dimension: entity.dimension,
        });
    } catch {}
});

world.afterEvents.playerSpawn.subscribe((ev) => {
    if (ev.initialSpawn) return;
    const player = ev.player;
    const point = deathPoints.get(player.id);
    if (!point || !player.hasTag(OWNER_TAG)) return;
    deathPoints.delete(player.id);
    system.runTimeout(() => {
        try {
            if (player.isValid && player.dimension.id === point.dimension.id) {
                player.teleport(point.location, { dimension: point.dimension });
            }
        } catch {}
        const health = player.getComponent(EntityComponentTypes.Health);
        if (health) health.resetToMaxValue();
        if (!hasEndSword(player) && !droppedEndSwordExists()) {
            const inv = player.getComponent(EntityComponentTypes.Inventory);
            if (inv && inv.container) inv.container.addItem(makeEndSword());
        }
    }, 5);
});

// 每 10 tick：确保剑死亡不掉落、被 /clear 后补回、主人不死
system.runInterval(() => {
    for (const player of world.getPlayers()) {
        // 拿着剑就登记为主人
        if (isEndSword(getHeldItem(player))) player.addTag(OWNER_TAG);
        if (!player.hasTag(OWNER_TAG)) continue;

        // 补回被 /clear 清掉的剑，并保证 keepOnDeath
        const inv = player.getComponent(EntityComponentTypes.Inventory);
        if (inv && inv.container) {
            let found = false;
            for (let i = 0; i < inv.container.size; i++) {
                const item = inv.container.getItem(i);
                if (isEndSword(item)) {
                    found = true;
                    if (!item.keepOnDeath) {
                        item.keepOnDeath = true;
                        inv.container.setItem(i, item);
                    }
                }
            }
            // 只在剑凭空消失（如 /clear）时补回；世界里有掉落的剑说明是主动丢弃，不补
            if (!found && !droppedEndSwordExists()) inv.container.addItem(makeEndSword());
        }

        // 主人不可死亡：满血 + 抗性/防火
        const health = player.getComponent(EntityComponentTypes.Health);
        if (health && health.currentValue < health.effectiveMax) {
            health.setCurrentValue(health.effectiveMax);
        }
        player.addEffect("resistance", 60, { amplifier: 255, showParticles: false });
        player.addEffect("fire_resistance", 60, { amplifier: 0, showParticles: false });
    }
}, 10);
