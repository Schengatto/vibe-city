const ACH_EVENT_TYPES = [
  'job:start', 'job:complete', 'job:fail',
  'vehicle:damage', 'vehicle:enter',
  'wanted:change', 'kill', 'player:down',
  'run:start', 'run:end',
  'combo:change', 'combo:break',
];

let achProgress = achInitial();
let achSession = achSessionInitial();
const achToastQueue = [];

function achLoad() {
  const stored = store.get('achievements', null);
  return achIsImportable(stored) ? stored : achInitial();
}

function achSave() {
  store.set('achievements', achProgress);
}

function achContext() {
  return {
    vehicleKind: player.car ? vehicleKindOf(player.car) : null,
    wanted,
    runMode: runConfig ? runConfig.mode : null,
  };
}

function achCommit(progress) {
  if (progress === achProgress) return;
  achProgress = progress;
  achSave();
}

function achHandle(type, payload) {
  const result = achEvaluate(achProgress, achSession, type, payload, achContext(), Date.now());
  achSession = result.session;
  achCommit(result.progress);
  for (const id of result.unlocked) {
    achToastQueue.push(id);
    gameEvents.emit('ach:unlock', { id });
  }
}

function achBackfill() {
  achCommit(achSeedFromBests(achProgress, store.get('shiftBests', null), Date.now()).progress);
}

function achInit() {
  achProgress = achLoad();
  achSession = achSessionInitial();
  achBackfill();
  for (const type of ACH_EVENT_TYPES) gameEvents.on(type, payload => achHandle(type, payload));
}

achInit();
