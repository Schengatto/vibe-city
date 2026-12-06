function grantWeaponAmmo(pl, weaponIndex) {
  pl.ammo[weaponIndex] = WEAPONS[weaponIndex].ammo || 0;
}

function loadoutAmmo(owned, savedAmmo) {
  return WEAPONS.map((weapon, i) => {
    if (!owned[i] || !weapon.ammo) return 0;
    const saved = Array.isArray(savedAmmo) ? Math.trunc(Number(savedAmmo[i]) || 0) : 0;
    return saved > 0 ? Math.min(saved, weapon.ammo) : weapon.ammo;
  });
}

function dropEmptyWeapon(weaponIndex) {
  player.owned[weaponIndex] = false;
  player.weaponIdx = 0;
  pushEvent(player, 'ammo.empty', { icon: WEAPONS[weaponIndex].icon });
}

function spendWeaponAmmo() {
  const weaponIndex = player.weaponIdx;
  if (WEAPONS[weaponIndex].melee) return;
  player.ammo[weaponIndex] = Math.max(0, (player.ammo[weaponIndex] | 0) - 1);
  if (player.ammo[weaponIndex] === 0) dropEmptyWeapon(weaponIndex);
  updateWeapon();
}
