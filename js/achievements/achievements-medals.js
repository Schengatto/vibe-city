const ACH_MEDAL_LOOK = {
  firstShift: { icon: 'briefcase', metal: 'bronze' },
  taxi25: { icon: 'taxi', metal: 'silver' },
  pizza25: { icon: 'pizza', metal: 'silver' },
  ambulance25: { icon: 'ambulance', metal: 'silver' },
  patrol25: { icon: 'police-car', metal: 'silver' },
  fire25: { icon: 'fire-truck', metal: 'silver' },
  jobs200: { icon: 'buildings', metal: 'gold' },
  allRounder: { icon: 'map-trifold', metal: 'gold' },
  cleanTaxi10: { icon: 'car-profile', metal: 'silver' },
  photoFinish: { icon: 'flag-checkered', metal: 'silver' },
  speedDemon: { icon: 'timer', metal: 'silver' },
  onTheRun: { icon: 'siren', metal: 'silver' },
  bulletproof: { icon: 'shield-chevron', metal: 'gold' },
  backToWork: { icon: 'arrow-counter-clockwise', metal: 'bronze' },
  bronzeAny: { icon: 'medal', metal: 'bronze' },
  silverAny: { icon: 'medal', metal: 'silver' },
  goldAny: { icon: 'medal', metal: 'gold' },
  goldAll: { icon: 'crown-simple', metal: 'gold' },
  personalBest5: { icon: 'arrow-up', metal: 'silver' },
  tankDriver: { icon: 'sword', metal: 'bronze' },
  garage: { icon: 'car', metal: 'silver' },
  slippery: { icon: 'shield-warning', metal: 'silver' },
  fiveStars: { icon: 'star', metal: 'gold' },
  pacifist: { icon: 'users', metal: 'gold' },
  comboX3: { icon: 'coins', metal: 'bronze' },
  comboX5: { icon: 'trophy', metal: 'silver' },
  comboShift: { icon: 'infinity', metal: 'gold' },
  heavyMetal: { icon: 'crosshair', metal: 'silver' },
  truckerFirst: { icon: 'fire-truck', metal: 'bronze' },
  trucker25: { icon: 'briefcase', metal: 'silver' },
  freightPristine5: { icon: 'shield-chevron', metal: 'silver' },
  explosive10: { icon: 'warning-circle', metal: 'gold' },
  longHaul: { icon: 'map-trifold', metal: 'silver' },
  justInTime: { icon: 'timer', metal: 'gold' },
  truckerShift: { icon: 'truck', metal: 'bronze' },
  truckerGold: { icon: 'truck', metal: 'gold' },
  intactLoad: { icon: 'shield-chevron', metal: 'silver' },
  powderKeg: { icon: 'warning-circle', metal: 'gold' },
};
const ACH_MEDAL_FALLBACK = { icon: 'medal', metal: 'bronze' };

function achMedalProgress(row) {
  if (row.done) return 1;
  return row.bar === null ? 0 : row.bar;
}

function achMedalModel(row) {
  const look = ACH_MEDAL_LOOK[row.id] || ACH_MEDAL_FALLBACK;
  const showsCount = !row.done && row.bar !== null;
  return {
    id: row.id,
    icon: look.icon,
    metal: look.metal,
    done: row.done,
    date: row.date,
    progress: achMedalProgress(row),
    countText: showsCount ? row.value + '/' + row.goal : '',
  };
}

if (typeof module !== 'undefined') module.exports = { ACH_MEDAL_LOOK, achMedalModel };
