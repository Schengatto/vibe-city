function genSpCity() {
  spCityBuildLand();
  spCityBuildSeaDistance();
  spCityBuildBeachDistance();
  spCityBuildGraph();
  pickDistricts();
  bakeRoads();
  bakeSidewalksAndBlocks();
  spCityBakeVerge();
  spCityBakePortCoast();
  if (!PEACE_CITY) spCityPlaceArmy();
  spCityBakeGolf();
  spCityBuildVillaLots();
  carveAlleys();
  spCityBakeBeach();
}
