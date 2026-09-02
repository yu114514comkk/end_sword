import { world, system, ItemStack, EquipmentSlot, EntityComponentTypes, GameMode, EnchantmentTypes } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";

const SWORD_NAME = "结束之剑";
const SWORD_TYPE = "minecraft:wooden_sword";
const OWNER_TAG = "end_sword_owner";
const SAVED_MODE_KEY = "end_sword_saved_mode";
const RESTORE_MODE_KEY = "end_sword_restore_mode";
const FORCE_MODE_KEY = "end_sword_force_mode";
const DANGER_ENABLED_KEY = "end_sword_danger_enabled";
const DANGER_TARGET_KEY = "end_sword_danger_target";

// 立即重生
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

function getModeName(mode) {
    if (mode === GameMode.survival) return "生存";
    if (mode === GameMode.creative) return "创造";
    if (mode === GameMode.adventure) return "冒险";
    return "默认(强制创造)";
}

// ==================== UI 系统 ====================

async function showMainMenu(player) {
    const form = new ActionFormData()
        .title("§c结束之剑 §7- 控制面板")
        .body("§7选择要进行的操作")
        .button("§e设置游戏模式\n§7当前: " + getModeName(player.getGameMode()))
        .button("§4危险选项\n§7" + (world.getDynamicProperty(DANGER_ENABLED_KEY) ? "§c已开启" : "§a已关闭"));
    
    const response = await form.show(player);
    if (response.canceled) return;
    
    if (response.selection === 0) showGameModeMenu(player);
    else if (response.selection === 1) showDangerMenu(player);
}

async function showGameModeMenu(player) {
    const currentForced = player.getDynamicProperty(FORCE_MODE_KEY);
    const options = ["§7默认 (强制创造)", "生存", "创造", "冒险"];
    let defaultIndex = 0;
    if (currentForced === GameMode.survival) defaultIndex = 1;
    else if (currentForced === GameMode.creative) defaultIndex = 2;
    else if (currentForced === GameMode.adventure) defaultIndex = 3;
    
    const form = new ModalFormData()
        .title("§e设置游戏模式")
        .dropdown("§7选择持剑时的游戏模式\n§8选'默认'则自动强制创造", options, defaultIndex);
    
    const response = await form.show(player);
    if (response.canceled || !response.formValues) return;
    
    const index = response.formValues[0];
    if (index === 0) {
        player.removeDynamicProperty(FORCE_MODE_KEY);
        player.sendMessage("§a已恢复默认：持剑时强制创造模式");
    } else {
        const modes = [null, GameMode.survival, GameMode.creative, GameMode.adventure];
        const mode = modes[index];
        player.setDynamicProperty(FORCE_MODE_KEY, mode);
        try { player.setGameMode(mode); } catch {}
        player.sendMessage(`§a已设置持剑游戏模式为: ${getModeName(mode)}`);
    }
}

async function showDangerMenu(player) {
    const isEnabled = world.getDynamicProperty(DANGER_ENABLED_KEY) === true;
    const target = world.getDynamicProperty(DANGER_TARGET_KEY) || "";
    
    const form = new ModalFormData()
        .title("§4⚠ 危险选项")
        .textField("§c确认码", "输入 yesyesyes 以修改", "")
        .toggle("§c启用生物删除", isEnabled)
        .textField("§7目标生物ID", "例如: minecraft:zombie", target)
        .label("§8说明: 开启后持续清除目标生物\n§4警告: 移除行为包后此功能将失效！\n§7脚本无法永久修改存档生成规则。");
    
    const response = await form.show(player);
    if (response.canceled || !response.formValues) return;
    
    const [code, enabled, targetId] = response.formValues;
    
    if (code !== "yesyesyes") {
        player.sendMessage("§c确认码错误，未做任何更改。");
        return;
    }
    
    world.setDynamicProperty(DANGER_ENABLED_KEY, enabled);
    if (targetId && targetId.trim()) {
        world.setDynamicProperty(DANGER_TARGET_KEY, targetId.trim());
    }
    
    player.sendMessage(enabled ? "§4危险选项已开启！" : "§a危险选项已关闭。");
    if (enabled && targetId) {
        player.sendMessage(`§7目标生物: ${targetId.trim()}`);
    }
}

// ==================== 事件监听 ====================

// 右键使用
world.afterEvents.itemUse.subscribe((ev) => {
    const player = ev.source;
    const item = ev.itemStack;
    if (!isEndSword(item)) return;
    
    player.addTag(OWNER_TAG);
    
    // 潜行+右键 = 40格闪电清场
    if (player.isSneaking) {
        const dimension = player.dimension;
        const center = player.location;
        const entities = dimension.getEntities({ location: center, maxDistance: 40 });
        
        for (const entity of entities) {
            if (entity.id === player.id) continue;
            const loc = entity.location;
            try {
                dimension.spawnEntity("minecraft:lightning_bolt", loc);
            } catch (e) {
                try {
                    dimension.runCommand(`summon lightning_bolt ${Math.floor(loc.x)} ${Math.floor(loc.y)} ${Math.floor(loc.z)}`);
                } catch {}
            }
            system.runTimeout(() => {
                try { entity.remove(); } catch { try { entity.kill(); } catch {} }
            }, 3);
        }
        return;
    }
    
    // 普通右键 = 打开UI
    showMainMenu(player);
});

// 左键攻击
world.afterEvents.entityHitEntity.subscribe((ev) => {
    const attacker = ev.damagingEntity;
    const target = ev.hitEntity;
    if (attacker.typeId !== "minecraft:player") return;
    if (!isEndSword(getHeldItem(attacker))) return;

    attacker.addTag(OWNER_TAG);

    if (target.typeId === "minecraft:player") {
        const targetPlayer = target;
        const originalMode = targetPlayer.getGameMode();
        if (originalMode !== GameMode.survival) {
            targetPlayer.setGameMode(GameMode.survival);
            targetPlayer.setDynamicProperty(RESTORE_MODE_KEY, originalMode);
        }
        system.runTimeout(() => targetPlayer.kill(), 1);
    } else {
        try { target.remove(); } catch { target.kill(); }
    }
});

// 被击杀玩家重生后恢复模式
world.afterEvents.playerSpawn.subscribe((ev) => {
    const player = ev.player;
    const restoreMode = player.getDynamicProperty(RESTORE_MODE_KEY);
    if (restoreMode !== undefined) {
        system.runTimeout(() => {
            try { player.setGameMode(restoreMode); } catch {}
            player.removeDynamicProperty(RESTORE_MODE_KEY);
        }, 5);
    }
});

// 保险回血
world.afterEvents.entityHurt.subscribe((ev) => {
    const entity = ev.hurtEntity;
    if (entity.typeId !== "minecraft:player" || !entity.hasTag(OWNER_TAG)) return;
    const health = entity.getComponent(EntityComponentTypes.Health);
    if (health) health.resetToMaxValue();
});

// 危险选项：拦截新生成
world.afterEvents.entitySpawn.subscribe((ev) => {
    if (world.getDynamicProperty(DANGER_ENABLED_KEY) !== true) return;
    const targetId = world.getDynamicProperty(DANGER_TARGET_KEY);
    if (!targetId) return;
    if (ev.entity.typeId === targetId) {
        system.runTimeout(() => {
            try { ev.entity.remove(); } catch {}
        }, 1);
    }
});

// 危险选项：定时清理已存在的
system.runInterval(() => {
    if (world.getDynamicProperty(DANGER_ENABLED_KEY) !== true) return;
    const targetId = world.getDynamicProperty(DANGER_TARGET_KEY);
    if (!targetId) return;
    
    for (const dimId of ["overworld", "nether", "the_end"]) {
        try {
            const dim = world.getDimension(dimId);
            for (const entity of dim.getEntities({ type: targetId })) {
                try { entity.remove(); } catch {}
            }
        } catch {}
    }
}, 20);

// ==================== 主循环 ====================

system.runInterval(() => {
    for (const player of world.getPlayers()) {
        const hasSword = hasEndSword(player);

        if (hasSword) {
            if (!player.hasTag(OWNER_TAG)) {
                player.setDynamicProperty(SAVED_MODE_KEY, player.getGameMode());
                player.addTag(OWNER_TAG);
            }
            
            // 优先使用UI设置的模式，否则默认强制创造
            const forcedMode = player.getDynamicProperty(FORCE_MODE_KEY);
            if (forcedMode !== undefined) {
                try { player.setGameMode(forcedMode); } catch {}
            } else {
                try { player.setGameMode(GameMode.creative); } catch {}
            }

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

            player.addEffect("resistance", 999999, { amplifier: 255, showParticles: false });
            player.addEffect("fire_resistance", 999999, { amplifier: 0, showParticles: false });

        } else {
            if (player.hasTag(OWNER_TAG)) {
                const savedMode = player.getDynamicProperty(SAVED_MODE_KEY);
                if (savedMode !== undefined) {
                    try { player.setGameMode(savedMode); } catch {}
                    player.removeDynamicProperty(SAVED_MODE_KEY);
                } else {
                    try { player.setGameMode(GameMode.survival); } catch {}
                }
                player.removeTag(OWNER_TAG);
                player.removeDynamicProperty(FORCE_MODE_KEY);
            }
        }
    }
}, 10);
