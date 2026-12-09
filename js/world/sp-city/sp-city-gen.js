function genSpCity() {
  spCityBuildLand();
  spCityBuildSeaDistance();
  spCityBuildBeachDistance();
  spCityBuildGraph();
  spCityBuildBridgeDecks();
  pickDistricts();
  bakeRoads();
  bakeSidewalksAndBlocks();
  spCityBakeVerge();
  spCityBakePortCoast();
  if (!PEACE_CITY) spCityPlaceArmy();
  spCityBakeGolf();
  spCityBuildVillaLots();
  carveAlleys();
}
